'use strict'
// node --test desktop/tests/merge.cjs. Accepted work put into a project (merge.cjs), with real Git: the project is as it
// was or has it all, wherever it is stopped, and nothing of the owner's is written over.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { execFileSync, spawn, spawnSync } = require('node:child_process')
const { merge, mend } = require('../merge.cjs')
const env = { PATH: '/usr/bin:/bin', HOME: tmpdir(), GIT_CONFIG_GLOBAL: '/dev/null' }
const git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim()
const write = (dir, files) => { for (const [path, text] of Object.entries(files)) { const at = join(dir, path); if (text === null) fs.rmSync(at, { recursive: true }); else { fs.mkdirSync(join(at, '..'), { recursive: true }); fs.writeFileSync(at, text) } } }
const has = (dir, path) => fs.existsSync(join(dir, path)), read = (dir, path) => fs.readFileSync(join(dir, path), 'utf8')

if (['stop', 'wait'].includes(process.argv[2])) {
  const [dir, sha, n] = process.argv.slice(3)
  let k = 0
  // Stands still before the branch moves, with the files in place.
  if (process.argv[2] === 'wait') { merge(dir, sha, { branch: 'main', words: 'In', moment: m => { if (m === 'branch') { fs.writeSync(1, 'there'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0) } } }); return }
  merge(dir, sha, { branch: 'main', words: 'In', moment: () => { if (k++ === Number(n)) process.kill(process.pid, 'SIGKILL') } }).then(() => console.log(k))
  return
}
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'merge-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
let n = 0
// A project, and a commit made beside it that changes `work`.
const FIRST = { 'notes.txt': 'one\ntwo\n', 'old/gone.txt': 'gone\n', 'shape': 'a file\n', 'run.sh': 'echo\n' }
function repo(work, first = FIRST) {
  const dir = join(base, 'project-' + ++n), copy = join(base, 'copy-' + n)
  fs.mkdirSync(dir); git(dir, 'init', '-q', '-b', 'main'); write(dir, first); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'Start')
  git(dir, 'worktree', 'add', '-q', '-b', 'work', copy); write(copy, work); if (has(copy, 'run.sh')) fs.chmodSync(join(copy, 'run.sh'), 0o755)
  git(copy, 'add', '-A'); git(copy, 'commit', '-qm', 'Work')
  return { dir, copy, sha: git(copy, 'rev-parse', 'HEAD') }
}
const WORK = { 'notes.txt': 'one\nTWO\n', 'old/gone.txt': null, 'shape': null, 'shape/inner.txt': 'now a folder\n', 'new/deep/a.txt': 'new\n' }
// All of the project as the owner sees it, and what Git says of it.
const all = (dir, at = '') => fs.readdirSync(join(dir, at), { withFileTypes: true }).filter(e => e.name !== '.git').flatMap(e => { const p = at + e.name; return e.isDirectory() ? all(dir, p + '/') : [[p, e.isSymbolicLink() ? fs.readlinkSync(join(dir, p)) : read(dir, p), fs.lstatSync(join(dir, p)).mode & 0o111]] })
const seen = dir => ({ files: all(dir), head: git(dir, 'rev-parse', 'HEAD'), status: git(dir, 'status', '--porcelain') })
const clean = dir => { assert.ok(!has(dir, '.git/marlotte-merge') && !has(dir, '.git/index.lock')); assert.doesNotMatch(git(dir, 'worktree', 'list'), /marlotte-merge/); git(dir, 'fsck', '--no-dangling') }
const go = (dir, sha, more) => merge(dir, sha, { branch: 'main', words: 'Merge “Notes”', ...more })
const held = async (run, why, on) => { const error = await run.then(() => undefined, e => e); assert.equal(error?.why, why, error?.stack ?? 'it went in'); if (on) assert.deepEqual(error.on, on) }

test('accepted work goes in as one merge, and the project is clean after it', async () => {
  const { dir, sha } = repo({ ...WORK, 'a.win': 'x\r\n' }, { ...FIRST, '.gitattributes': '*.win text eol=crlf\n' })
  fs.mkdirSync(join(dir, '.claude/worktrees/x'), { recursive: true }); write(dir, { '.claude/worktrees/x/y': 'copy', 'mine.txt': 'not tracked' })
  const from = git(dir, 'rev-parse', 'HEAD'), to = await go(dir, sha)
  assert.deepEqual(git(dir, 'log', '-1', '--format=%P|%s|%an', to), `${from} ${sha}|Merge “Notes”|Marlotte`)
  assert.equal(git(dir, 'symbolic-ref', '--short', 'HEAD'), 'main')
  assert.equal(git(dir, 'rev-parse', 'HEAD'), to)
  assert.deepEqual(git(dir, 'status', '--porcelain'), '?? .claude/\n?? mine.txt')
  assert.deepEqual([read(dir, 'notes.txt'), read(dir, 'shape/inner.txt'), has(dir, 'old'), read(dir, 'a.win'), fs.statSync(join(dir, 'run.sh')).mode & 0o100], ['one\nTWO\n', 'now a folder\n', false, 'x\r\n', 0o100])
  clean(dir)
})
test('stopped at any moment, the project is as it was or has it all, and the next try puts it in once', { timeout: 600_000 }, async () => {
  const whole = repo(WORK), count = Number(spawnSync(process.execPath, [__filename, 'stop', whole.dir, whole.sha, '-1'], { encoding: 'utf8' }).stdout)
  assert.ok(count > 12, String(count))
  const after_ = all(whole.dir)
  let before = 0, done = 0
  for (let k = 0; k < count; k++) {
    const { dir, sha } = repo(WORK), was = seen(dir)
    assert.equal(spawnSync(process.execPath, [__filename, 'stop', dir, sha, String(k)]).signal, 'SIGKILL')
    await mend(dir)
    const now = seen(dir)
    if (now.head === was.head) { assert.deepEqual(now, was, 'moment ' + k); before++ } else { assert.deepEqual([now.files, now.status], [after_, ''], 'moment ' + k); done++ }
    const again = await go(dir, sha)
    assert.deepEqual([all(dir), git(dir, 'status', '--porcelain'), git(dir, 'rev-parse', 'HEAD'), git(dir, 'rev-list', '--count', '--merges', 'HEAD')], [after_, '', again, '1'], 'moment ' + k)
    clean(dir)
  }
  assert.ok(before && done, [before, done].join())
})
test('what he writes after it was stopped halfway is still there', async () => {
  for (const k of [5, 8, 10, 12]) {
    const { dir, sha } = repo(WORK)
    spawnSync(process.execPath, [__filename, 'stop', dir, sha, String(k)])
    write(dir, { 'notes.txt': 'mine now\n' })
    await mend(dir)
    assert.equal(read(dir, 'notes.txt'), 'mine now\n')
    assert.equal(git(dir, 'status', '--porcelain'), 'M notes.txt')
    await held(go(dir, sha), 'dirty')
  }
})
test('a conflict leaves the project as it was and names the files', async () => {
  const { dir, sha } = repo(WORK)
  write(dir, { 'notes.txt': 'one\nmine\n' }); git(dir, 'commit', '-qam', 'Mine')
  const was = seen(dir)
  await held(go(dir, sha), 'clash', ['notes.txt'])
  assert.deepEqual(seen(dir), was); clean(dir)
})
test('nothing starts over his own changes, on another branch, or while Git is at work', async () => {
  for (const [why, on, set] of [
    ['dirty', undefined, d => write(d, { 'run.sh': 'mine\n' })],
    ['dirty', undefined, d => { write(d, { 'staged.txt': 'mine\n' }); git(d, 'add', 'staged.txt') }],
    ['way', 'new/deep/a.txt', d => write(d, { 'new/deep/a.txt': 'mine\n' })],
    ['way', 'new/deep/a.txt', d => { fs.appendFileSync(join(d, '.git/info/exclude'), 'new\n'); write(d, { 'new/deep/a.txt': 'ignored, and mine\n' }) }],
    ['way', 'new', d => write(d, { new: 'a file of mine\n' })],
    ['way', 'new', d => fs.symlinkSync(base, join(d, 'new'))],
    ['way', 'new/deep/a.txt/x', d => write(d, { 'new/deep/a.txt/x': 'mine\n' })],
    ['way', 'notes.txt', d => { git(d, 'update-index', '--assume-unchanged', 'notes.txt'); write(d, { 'notes.txt': 'hidden from Git\n' }) }],
    ['branch', 'other', d => git(d, 'checkout', '-q', '-b', 'other')],
    ['branch', undefined, d => git(d, 'checkout', '-q', '--detach')],
    ['busy', '.git/index.lock', d => fs.writeFileSync(join(d, '.git/index.lock'), 'his')],
    ['busy', undefined, d => fs.writeFileSync(join(d, '.git/MERGE_HEAD'), '')],
  ]) {
    const { dir, sha } = repo(WORK)
    set(dir)
    const was = [all(dir), git(dir, 'rev-parse', 'HEAD')]
    await held(go(dir, sha), why, on)
    assert.deepEqual([all(dir), git(dir, 'rev-parse', 'HEAD')], was, why)
    assert.ok(!has(dir, '.git/marlotte-merge'))
    if (why === 'busy') continue
    assert.ok(!has(dir, '.git/index.lock'))
  }
})
test('a hook that says no stops it, and the hook is the project’s own, not one the work brings', async () => {
  const no = repo(WORK), was = seen(no.dir)
  fs.writeFileSync(join(no.dir, '.git/hooks/pre-merge-commit'), '#!/bin/sh\ngrep -q TWO notes.txt && echo "No shouting" >&2 && exit 1\n', { mode: 0o755 })
  const error = await go(no.dir, no.sha).catch(e => e)
  assert.deepEqual([error.why, /No shouting/.test(error.on)], ['refused', true])
  assert.deepEqual(seen(no.dir), was); clean(no.dir)
  const { dir, sha, copy } = repo({ 'hooks/pre-merge-commit': '#!/bin/sh\necho theirs > ' + join(base, 'ran') + '\n' }, { 'hooks/pre-merge-commit': '#!/bin/sh\necho his > ' + join(base, 'ran') + '\n' })
  fs.chmodSync(join(dir, 'hooks/pre-merge-commit'), 0o755); git(dir, 'commit', '-qam', 'Run it')
  git(dir, 'config', 'core.hooksPath', 'hooks')
  await go(dir, sha)
  assert.equal(fs.readFileSync(join(base, 'ran'), 'utf8'), 'his\n'); assert.ok(copy)
})
test('his own commit in between is kept, and so is a file he saves at that very moment', async () => {
  const one = repo(WORK)
  let did
  await go(one.dir, one.sha, { moment: m => { if (m === 'lock' && !did) { did = true; write(one.dir, { 'his.txt': 'his\n' }); git(one.dir, 'add', 'his.txt'); git(one.dir, 'commit', '-qm', 'His') } } })
  assert.deepEqual([read(one.dir, 'his.txt'), read(one.dir, 'notes.txt'), git(one.dir, 'status', '--porcelain'), git(one.dir, 'log', '-1', '--format=%s', 'HEAD^1')], ['his\n', 'one\nTWO\n', '', 'His'])
  clean(one.dir)
  const two = repo(WORK), head = git(two.dir, 'rev-parse', 'HEAD')
  await held(go(two.dir, two.sha, { moment: m => { if (m === 'away notes.txt') write(two.dir, { 'notes.txt': 'saved just now, and longer\n' }) } }), 'dirty')
  assert.deepEqual([read(two.dir, 'notes.txt'), read(two.dir, 'old/gone.txt'), read(two.dir, 'shape'), has(two.dir, 'new'), git(two.dir, 'rev-parse', 'HEAD')], ['saved just now, and longer\n', 'gone\n', 'a file\n', false, head])
  clean(two.dir)
  const three = repo(WORK)
  await held(go(three.dir, three.sha, { moment: m => { if (m === 'in new/deep/a.txt') write(three.dir, { 'new/deep/a.txt': 'his\n' }) } }), 'way', 'new/deep/a.txt')
  assert.deepEqual([read(three.dir, 'new/deep/a.txt'), read(three.dir, 'notes.txt'), git(three.dir, 'status', '--porcelain')], ['his\n', 'one\ntwo\n', '?? new/'])
})
test('another Marlotte that is at it is left alone, and set right once it is gone', async () => {
  const { dir, sha } = repo(WORK), was = seen(dir)
  const other = spawn(process.execPath, [__filename, 'wait', dir, sha], { stdio: ['ignore', 'pipe', 'inherit'] })
  await new Promise(go => other.stdout.once('data', go))
  const half = all(dir)
  await held(mend(dir), 'busy'); await held(go(dir, sha), 'busy')
  assert.deepEqual(all(dir), half)
  other.kill('SIGKILL'); await new Promise(go => other.once('exit', go))
  await mend(dir)
  assert.deepEqual(seen(dir), was); clean(dir)
})
test('names, links and what is run are kept as they are', async () => {
  const { dir, copy } = repo({ 'a b/“q”\n.txt': 'odd\n' })
  fs.symlinkSync('notes.txt', join(copy, 'link')); git(copy, 'add', '-A'); git(copy, 'commit', '-qm', 'Link')
  await go(dir, git(copy, 'rev-parse', 'HEAD'))
  assert.deepEqual([fs.readlinkSync(join(dir, 'link')), read(dir, 'a b/“q”\n.txt'), git(dir, 'status', '--porcelain')], ['notes.txt', 'odd\n', ''])
})
test('work Git has to write in a way of its own changes nothing, and says which file', async () => {
  const cases = { attributes: [repo({ ...WORK, 'sub/.gitattributes': '* text\n' }), 'sub/.gitattributes'], filter: [repo({ 'a.up': 'new\n' }), 'a.up'], capitals: [repo({ 'Notes.txt': 'one\n' }, { 'other.txt': 'x\n' }), 'Notes.txt'] }
  git(cases.filter[0].dir, 'config', 'filter.up.clean', 'cat'); write(cases.filter[0].dir, { '.git/info/attributes': '*.up filter=up\n' })
  const { dir, copy } = cases.capitals[0]; write(dir, { 'notes.txt': 'one\n' }); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'Small'); assert.ok(copy)
  for (const [why, [{ dir, sha }, on]] of Object.entries(cases)) { const was = seen(dir); await held(go(dir, sha), why, on); assert.deepEqual(seen(dir), was, why); clean(dir) }
})
test('when what was moved can’t be put back, the note and his files stay until it can', async () => {
  const { dir, sha } = repo(WORK), was = seen(dir), real = fs.renameSync
  fs.renameSync = (a, b) => { if (String(a).includes('/old/') && !String(b).includes('/marlotte-merge/')) throw Object.assign(Error('EPERM'), { code: 'EPERM' }); return real(a, b) }
  try {
    await held(go(dir, sha, { moment: m => { if (m === 'branch') throw Error('first') } }), 'half')
    assert.ok(has(dir, '.git/marlotte-merge/note.json') && has(dir, '.git/marlotte-merge/old/notes.txt'))
    await held(mend(dir), 'half'); await held(go(dir, sha), 'half')
  } finally { fs.renameSync = real }
  await mend(dir); assert.deepEqual(seen(dir), was); clean(dir)
  await go(dir, sha); clean(dir)
})
test('in a copy of the project what is left of a merge is his, and nothing is moved', async () => {
  const { dir, sha } = repo(WORK), other = dir + '-copied'
  spawnSync(process.execPath, [__filename, 'stop', dir, sha, '10'])
  fs.cpSync(dir, other, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true })
  const was = all(other); await held(mend(other), 'copied'); await held(go(other, sha), 'copied')
  assert.deepEqual(all(other), was); assert.ok(has(other, '.git/marlotte-merge/note.json'))
  await mend(dir); clean(dir)
})
test('what a commit is can’t be swapped for something else', async () => {
  const { dir, copy, sha } = repo({ 'good.txt': 'good\n' })
  write(copy, { 'bad.txt': 'bad\n' }); git(copy, 'add', '-A'); git(copy, 'commit', '-qm', 'Bad'); const bad = git(copy, 'rev-parse', 'HEAD')
  git(copy, 'replace', sha, bad); const to = await go(dir, sha)
  assert.deepEqual([has(dir, 'good.txt'), has(dir, 'bad.txt')], [true, false])
  assert.equal(execFileSync('/usr/bin/git', ['-C', dir, '--no-replace-objects', 'ls-tree', '-r', '--name-only', to], { encoding: 'utf8' }).includes('bad.txt'), false)
})
test('the project’s own hook reads what is really there', async () => {
  const { dir, copy, sha } = repo({ 'good.txt': 'bad\n' }), blob = text => execFileSync('/usr/bin/git', ['-C', copy, 'hash-object', '-w', '--stdin'], { input: text, encoding: 'utf8', env }).trim()
  git(copy, 'replace', blob('bad\n'), blob('good\n'))
  fs.writeFileSync(join(dir, '.git/hooks/pre-merge-commit'), '#!/bin/sh\nif git show :good.txt | grep -q bad; then echo Not that; exit 1; fi\n', { mode: 0o755 })
  await held(go(dir, sha), 'refused', 'Not that'); assert.equal(has(dir, 'good.txt'), false)
})
test('rules that arrive with the work run none of his programs', async () => {
  for (const name of ['.gitattributes', 'deep/.gitattributes']) {
    const { dir, sha } = repo({ [name]: '*.txt filter=his\n', 'deep/a.txt': 'a\n', 'z.txt': 'z\n' }), ran = join(dir, '.git/ran')
    git(dir, 'config', 'filter.his.smudge', `touch '${ran}'; cat`); git(dir, 'config', 'filter.his.clean', 'cat')
    await held(go(dir, sha), 'attributes', name); assert.deepEqual([fs.existsSync(ran), has(dir, 'z.txt')], [false, false]); clean(dir)
  }
  // Rules the project already has are his own.
  const { dir, sha } = repo({ '.gitattributes': '*.md text\n', 'b.md': 'b\n' }); write(dir, { '.gitattributes': '*.md text\n' }); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'Rules')
  await go(dir, sha); assert.equal(has(dir, 'b.md'), true)
})
test('another Marlotte that starts right after it is in keeps its folder', async () => {
  const { dir, sha } = repo(WORK), stage = join(dir, '.git/marlotte-merge'), real = fs.rmSync
  let theirs = false
  fs.rmSync = (path, how) => { real(path, how); if (path === stage && !theirs) { theirs = true; fs.mkdirSync(stage); fs.writeFileSync(join(stage, 'by.json'), '{}') } }
  try { await go(dir, sha) } finally { fs.rmSync = real }
  assert.deepEqual([theirs, has(dir, '.git/marlotte-merge/by.json')], [true, true])
})
test('another Marlotte that comes in between keeps its folder', async () => {
  const { dir, sha } = repo(WORK), stage = join(dir, '.git/marlotte-merge')
  const { stdout } = spawnSync('/bin/ps', ['-o', 'lstart=', '-p', String(process.ppid)], { encoding: 'utf8', env: { LC_ALL: 'C' } }), real = fs.rmSync
  let mine = 0
  // His commit makes it start again, and the other one claims the moment ours lets go.
  fs.rmSync = (path, how) => { real(path, how); if (path === stage && mine === 1) { mine = 2; fs.mkdirSync(stage); fs.writeFileSync(join(stage, 'by.json'), JSON.stringify({ pid: process.ppid, since: stdout.trim() }), { mode: 0o600 }) } }
  try { await held(go(dir, sha, { moment: m => { if (m === 'note' && !mine) { mine = 1; write(dir, { 'his.txt': 'his\n' }); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'His') } } }), 'busy') } finally { fs.rmSync = real }
  assert.deepEqual([mine, has(dir, '.git/marlotte-merge/by.json')], [2, true])
})
