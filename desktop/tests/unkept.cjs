'use strict'
// node --test desktop/tests/unkept.cjs. A result whose files can't be kept, through the real tools, with real Git and a
// project and a copy of its own. Only the Engine's command is a stand-in: it gives the journal and keeps what is recorded.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), { join, dirname, sep } = require('node:path'), { execFileSync } = require('node:child_process')
const { Worker } = require('node:worker_threads')
const { copies, copyOf, keeping, why } = require('../unkept.cjs'), { reader, refTo, workOf } = require('../work.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'unkept-')))
test.after(() => fs.rmSync(base, { recursive: true, force: true }))
const git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
let n = 0
// A project, and the copy that Marlotte named after `role`, with a file written in it.
function made(role = 'engineer', root = join(base, 'p' + ++n)) {
  const project = join(root, 'project'), name = role + '-0a1b2c3d', folder = join(project, '.claude/worktrees', name), ref = 'refs/marlotte/work/' + name
  fs.mkdirSync(project, { recursive: true }); git(project, 'init', '-q', '-b', 'main')
  fs.writeFileSync(join(project, 'a.txt'), 'one\n'); fs.writeFileSync(join(project, '.gitignore'), '.claude\n'); git(project, 'add', '.'); git(project, 'commit', '-qm', 'Start')
  git(project, 'worktree', 'add', '-q', '-b', 'work', folder); fs.writeFileSync(join(folder, 'new.txt'), 'work\n')
  return { project, folder, ref, lock: join(project, '.git', ref + '.lock'), kept: () => git(project, 'for-each-ref', '--format=%(objectname)', ref) }
}
// `me` reports step s1. Given is whether it was put on record as theirs, `before` has the kept commits that results here name so
// far, and `elsewhere` those of another Voyage. With `fails` the Engine doesn't take the result. `work` is what the app does for it, or nothing where it doesn't answer.
async function report(t, work, { me = 'engineer', given = true, commits, fails, before = [], elsewhere = [] } = {}) {
  const dir = fs.mkdtempSync(join(base, 'home-')), cli = join(dir, 'marlotte'), log = join(dir, 'log')
  const entry = (seq, kind, body) => ({ id: 've_' + seq, seq, kind, caller: 'agent:first-mate@demo', body })
  const entries = [entry(1, 'voyage', { title: 'Tides', status: 'open' }), entry(2, 'plan', { revision: 1, steps: [{ id: 's1', title: 'Send it', outcome: 'It arrives.', status: 'running', role: me }] }),
    ...(given ? [entry(3, 'assignment', { step: 's1', holder: { role: me } })] : []), ...before.map((sha, i) => ({ ...entry(10 + i, 'handback', { assignment: 've_3', outcome: 'It arrived.' }), refs: [refTo(sha)] }))]
  const other = [entry(1, 'voyage', { title: 'Other', status: 'done' }), ...elsewhere.map((sha, i) => ({ ...entry(10 + i, 'handback', { assignment: 've_3', outcome: 'It arrived.' }), refs: [refTo(sha)] }))]
  fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), op = a[2], input = JSON.parse(a[a.indexOf('--input') + 1])
const no = ${!!fails} && op === 'voyage.record' && input.kind === 'handback'
if (op === 'voyage.record' && !no) fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(input) + '\\n')
const result = op === 'voyage.list' ? { voyages: [{ voyage: 'tides' }, { voyage: 'other' }] } : op === 'voyage.entries' ? { entries: input.voyage === 'other' ? ${JSON.stringify(other)} : ${JSON.stringify(entries)} } : op === 'voyage.record' ? { id: 've_9' } : { operations: [] }
console.log(JSON.stringify({ ...(no ? { ok: false, error: { code: 'busy', message: 'Not now.' } } : { ok: true }), receipt: { op, caller: { binding: 'cb_1', kind: 'agent', id: '${me}@demo' } }, result }))
`, { mode: 0o700 })
  const worker = new Worker(require.resolve('../tools-server.cjs'), { workerData: { cli, home: dir, binding: 'cb_1', presses: dir }, env: {} })
  t.after(() => worker.terminate())
  const reply = await new Promise((go, fail) => {
    worker.on('error', fail)
    worker.on('message', async m => {
      if (m.n === 1) return go(m.reply)
      if (m.ask === undefined) return
      let said = { ok: true, result: {} }
      if (m.request.op === 'work') try { said.result = await work(m.request.role, m.request.commits, m.request.redo, m.request.named) } catch (error) { said = { ok: false, message: error.message } }
      worker.postMessage({ said: m.ask, ...said })
    })
    worker.postMessage({ n: 1, message: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'voyage_report', arguments: { voyage: 'tides', step: 's1', result: 'It arrived.', ...(commits ? { commits } : {}) } } } })
  })
  const recorded = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse) : []
  return { failed: !!reply.result.isError, text: reply.result.content[0].text, recorded: recorded.map(x => x.kind), work: workOf(recorded.at(-1)?.refs) }
}
const quick = { pause: 60 }, files = (r, sha) => git(r.project, 'diff', '--name-only', sha + '^1', sha).split('\n').filter(Boolean)
// Nothing on the record, and the reason and what to do in words, with the work where it was.
function refused(got, words) {
  assert.deepEqual([got.failed, got.recorded], [true, []], got.text)
  assert.match(got.text, /couldn’t keep your files, so no result was recorded/); assert.match(got.text, words); assert.match(got.text, /put the step on hold and say why/)
}

test('a lock that another Git left: nothing is recorded, its place is named, and it goes in once that is gone', async t => {
  const r = made(), work = keeping(() => r, quick)
  fs.mkdirSync(dirname(r.lock), { recursive: true }); fs.writeFileSync(r.lock, '')
  const got = await report(t, work); refused(got, /Another Git command has it locked/); assert.ok(got.text.includes(r.lock), got.text)
  assert.deepEqual([r.kept(), fs.existsSync(r.lock), fs.readFileSync(join(r.folder, 'new.txt'), 'utf8')], ['', true, 'work\n'])
  fs.rmSync(r.lock)
  const next = await report(t, work); assert.deepEqual([next.failed, next.recorded, next.work], [false, ['handback'], r.kept()], next.text)
})
test('a lock that is gone in a moment is waited for, and nobody hears of it', async t => {
  const r = made(); fs.mkdirSync(dirname(r.lock), { recursive: true }); fs.writeFileSync(r.lock, '')
  setTimeout(() => fs.rmSync(r.lock), 500)
  const got = await report(t, keeping(() => r, { pause: 700 })); assert.deepEqual([got.failed, got.recorded, got.work], [false, ['handback'], r.kept()], got.text)
})
test('a full disk', async t => {
  const at = join(base, 'disk'), image = at + '.dmg'; fs.mkdirSync(at)
  execFileSync('hdiutil', ['create', '-quiet', '-size', '8m', '-fs', 'HFS+', '-volname', 'unkept', image]); execFileSync('hdiutil', ['attach', '-quiet', '-nobrowse', '-mountpoint', at, image])
  try {
    const r = made('engineer', at), fill = fs.openSync(join(at, 'fill'), 'w')
    assert.throws(() => { for (;;) fs.writeSync(fill, Buffer.alloc(4096, 1)) }, { code: 'ENOSPC' }); fs.closeSync(fill)
    refused(await report(t, keeping(() => r, quick)), /The disk is full/)
    fs.rmSync(join(at, 'fill'))
    const got = await report(t, keeping(() => r, quick)); assert.deepEqual([got.failed, got.work], [false, r.kept()], got.text)
  } finally { execFileSync('hdiutil', ['detach', '-quiet', '-force', at]) }
  assert.equal(why(Object.assign(Error('ENOSPC: no space left on device, mkdtemp'), { code: 'ENOSPC' }), base).how, 'full')
})
test('Git that takes too long, and what comes of it later doesn’t count', async t => {
  const r = made(); refused(await report(t, keeping(() => r, { limit: 1 })), /took too long/)
  await new Promise(go => setTimeout(go, 1500)); assert.equal(r.kept(), '')
})
test('a copy that is gone, a file Git can’t read, and an app that doesn’t answer', async t => {
  const gone = made(); fs.rmSync(gone.folder, { recursive: true })
  for (const commits of [undefined, ['abcdef12']]) { const got = await report(t, keeping(() => gone, quick), { commits }); refused(got, /isn’t there any more/); assert.ok(got.text.includes(gone.folder)) }
  const shut = made(); fs.chmodSync(join(shut.folder, 'new.txt'), 0)
  refused(await report(t, keeping(() => shut, quick)), /Git can’t read your copy \(.+\): .*new\.txt/)
  refused(await report(t, () => { throw Error('Gone') }), /The Marlotte app didn’t answer/)
})
test('a submodule is kept, checked out or not, and a repository without a commit inside the copy is named', async t => {
  const lib = join(base, 'lib'); fs.mkdirSync(lib); git(lib, 'init', '-q', '-b', 'main'); git(lib, 'commit', '-q', '--allow-empty', '-m', 'Start')
  for (const out of [false, true]) {
    const r = made(); git(r.folder, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', lib, 'vendor/lib'); git(r.folder, 'commit', '-qm', 'Lib')
    if (out) git(r.folder, 'submodule', 'deinit', '-q', '-f', 'vendor/lib')
    const got = await report(t, keeping(() => r, quick)); assert.deepEqual([got.failed, got.work], [false, r.kept()], got.text)
    assert.match(git(r.project, 'ls-tree', '-r', got.work), new RegExp(`160000 commit ${git(lib, 'rev-parse', 'HEAD')}\tvendor/lib`))
  }
  const r = made(), inner = join(r.folder, 'inner'); fs.mkdirSync(inner); git(inner, 'init', '-q'); fs.writeFileSync(join(inner, 'i.txt'), 'i\n')
  const at = /a repository of its own inside your copy \(inner\).*delete the \.git in that folder.*put the folder in \.gitignore/
  refused(await report(t, keeping(() => r, quick)), at)
  // With a commit Git would take it, as only the commit it is on. Added to Git or committed by the crew it is the same.
  git(inner, 'add', '.'); git(inner, 'commit', '-qm', 'Inner'); refused(await report(t, keeping(() => r, quick)), at)
  git(r.folder, 'add', '-A'); git(r.folder, 'commit', '-qm', 'With it'); refused(await report(t, keeping(() => r, quick)), at)
  // Each way out, as it is told.
  git(r.folder, 'rm', '-q', '--cached', 'inner'); fs.appendFileSync(join(r.folder, '.gitignore'), 'inner\n')
  let got = await report(t, keeping(() => r, quick)); assert.deepEqual([got.failed, files(r, got.work)], [false, ['.gitignore', 'new.txt']], got.text)
  fs.writeFileSync(join(r.folder, '.gitignore'), '.claude\n'); fs.rmSync(join(inner, '.git'), { recursive: true })
  got = await report(t, keeping(() => r, quick), { before: [got.work] }); assert.equal(got.failed, false, got.text); assert.equal(git(r.project, 'show', got.work + ':inner/i.txt'), 'i')
})
test('a repository that the project already had inside it is no trouble, listed or not', async t => {
  const r = made(), inner = join(r.project, 'inner'); fs.mkdirSync(inner); git(inner, 'init', '-q'); git(inner, 'commit', '-q', '--allow-empty', '-m', 'Inner')
  git(r.project, 'add', 'inner'); git(r.project, 'commit', '-qm', 'Had it'); assert.match(git(r.project, 'ls-tree', 'HEAD', 'inner'), /^160000/)
  git(r.folder, 'merge', '-q', 'main')
  const got = await report(t, keeping(() => r, quick)); assert.deepEqual([got.failed, files(r, got.work)], [false, ['new.txt']], got.text)
})

test('files kept for a result that never got on the record are shown with the next one, whatever was changed since', async t => {
  for (const more of [false, true]) {
    const r = made(), work = keeping(() => r, quick), first = await report(t, work, { fails: true })
    assert.deepEqual([first.failed, first.recorded, files(r, r.kept())], [true, [], ['new.txt']], first.text)
    if (more) fs.writeFileSync(join(r.folder, 'more.txt'), 'more\n')
    const wants = more ? ['more.txt', 'new.txt'] : ['new.txt'], got = await report(t, work); assert.deepEqual([got.failed, files(r, got.work)], [false, wants], got.text)
    const on = reader(() => [r.project]), refs = [refTo(got.work)]; await on.find([{ id: 'h', refs }]); assert.deepEqual(on.of(refs, 'h').files.map(f => f.path), wants)
    // With an earlier result on the record, only what came after that one, however often it failed.
    fs.writeFileSync(join(r.folder, 'next.txt'), 'next\n'); for (const _ of [1, 2]) await report(t, work, { fails: true, before: [got.work] })
    const next = await report(t, work, { before: [got.work] }); assert.deepEqual([files(r, next.work), git(r.project, 'merge-base', got.work, next.work)], [['next.txt'], got.work])
  }
})
test('a result of another Voyage counts as on the record, and one that is on another branch is still followed', async t => {
  const r = made(), work = keeping(() => r, quick); git(r.folder, 'add', '.'); git(r.folder, 'commit', '-qm', 'One'); const one = (await report(t, work)).work
  fs.writeFileSync(join(r.folder, 'b.txt'), 'b\n'); assert.deepEqual(files(r, (await report(t, work, { elsewhere: [one] })).work), ['b.txt'])
  git(r.folder, 'add', '.'); git(r.folder, 'commit', '-qm', 'Two'); const two = (await report(t, work, { elsewhere: [one] })).work
  git(r.folder, 'checkout', '-q', '-b', 'fresh', 'main'); fs.writeFileSync(join(r.folder, 'c.txt'), 'c\n'); assert.equal((await report(t, work, { fails: true, before: [one, two] })).failed, true)
  fs.rmSync(join(r.folder, 'c.txt')); git(r.folder, 'checkout', '-q', 'work'); fs.writeFileSync(join(r.folder, 'd.txt'), 'd\n')
  const got = await report(t, work, { before: [one, two] }); assert.deepEqual([files(r, got.work), git(r.project, 'merge-base', two, got.work)], [['d.txt'], two])
})
test('First mate’s own step isn’t put on record as theirs either', async t => {
  const r = made('first-mate'), work = keeping(() => r, quick), as = { me: 'first-mate', given: false }
  fs.mkdirSync(dirname(r.lock), { recursive: true }); fs.writeFileSync(r.lock, ''); refused(await report(t, work, as), /locked/)
  fs.rmSync(r.lock); const got = await report(t, work, as); assert.deepEqual([got.failed, got.recorded, got.work], [false, ['assignment', 'handback'], r.kept()], got.text)
})
test('what must still go through: no file changed, no copy of its own, and a commit that isn’t theirs is still named', async t => {
  const r = made(); fs.rmSync(join(r.folder, 'new.txt'))
  const none = await report(t, keeping(() => r, quick)); assert.deepEqual([none.failed, none.work], [false, r.kept()], none.text)
  for (const where of [{ folder: r.project, project: r.project }, { project: r.project }, {}]) {
    const got = await report(t, keeping(() => where, quick)); assert.deepEqual([got.failed, got.recorded, got.work], [false, ['handback'], undefined], got.text)
  }
  const got = await report(t, keeping(() => r, quick), { commits: ['abcdef12'] }); assert.equal(got.failed, true); assert.match(got.text, /Not in your copy’s history: abcdef12/); assert.deepEqual(got.recorded, [])
})

test('one who worked in the project itself, and has a copy again since, isn’t said to have lost anything', async t => {
  const r = made(), where = { folder: r.project, project: r.project }, got = await report(t, keeping(() => where, quick)); assert.deepEqual([got.failed, got.work], [false, undefined])
  const x = { id: 'h', kind: 'handback', caller: 'agent:engineer@demo', recorded_at: new Date(Date.now() + 1000).toISOString(), body: {} }; let direct = true
  const on = reader(() => [r.project], () => direct); await on.find([x]); assert.equal(on.of(undefined, 'h'), undefined)
  // Nothing tells the two apart now, so the page says only what holds for both (noFiles in hand.ts).
  direct = false; await on.find([x]); assert.deepEqual(on.of(undefined, 'h'), { unkept: r.folder })
})
test('a result that was recorded without its files is told from one that never had a copy', async () => {
  const r = made(), at = ms => new Date(Date.now() + ms).toISOString(), back = (id, more) => ({ id, kind: 'handback', caller: 'agent:engineer@demo', recorded_at: at(1000), body: {}, ...more })
  const of = async (x, direct) => { const on = reader(() => [r.project], direct); await on.find([x]); return on.of(x.refs, x.id) }
  assert.deepEqual(await of(back('1')), { unkept: r.folder })
  // It was made after that, whoever reported has none, or works in the project itself.
  for (const [x, direct] of [[back('2', { recorded_at: at(-3_600_000) })], [back('3', { caller: 'agent:first-mate@demo' })], [back('4', { caller: 'person:owner' })], [back('5'), name => name === 'engineer']]) assert.equal(await of(x, direct), undefined)
  // One whose files were kept says those, or that they can't be read now.
  const { work } = await keeping(() => r)('engineer'), kept = back('6', { refs: [{ kind: 'url', id: 'marlotte:work/' + work }] })
  assert.deepEqual((await of(kept)).files.map(f => f.path), ['new.txt'])
  // Under the owner's home it reads as they would write it, and the last copy before the result is the one.
  const home = os.userInfo().homedir, found = [{ role: 'engineer', folder: home + sep + 'one', made: 1 }, { role: 'engineer', folder: home + sep + 'two', made: 5 }]
  assert.deepEqual([3, 9].map(ms => copyOf(found, back('7', { recorded_at: new Date(ms).toISOString() }))), ['~/one', '~/two'])
  fs.rmSync(r.folder, { recursive: true }); assert.deepEqual(await copies([r.project]), []); assert.equal(await of(back('8')), undefined)
})
