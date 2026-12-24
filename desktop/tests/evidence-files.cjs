'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { open } = require('../evidence-files.cjs')

function repo(t) {
  const base = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'evidence-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = join(base, 'ship')
  fs.mkdirSync(root)
  const git = (...args) => execFileSync('/usr/bin/git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args],
    { cwd: root, encoding: 'utf8', env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } }).trim()
  git('init', '-q', '-b', 'main')
  const commit = (file, text, message) => { fs.writeFileSync(join(root, file), text); git('add', '-A'); git('commit', '-qm', message); return git('rev-parse', 'HEAD') }
  return { base, root, git, commit }
}

test('what is shown of a commit is that commit, whatever stand-in or parents its copy gives it', async t => {
  const { root, git, commit } = repo(t), show = async sha => { const files = open(root); await files.find([{ kind: 'commit', id: sha }]); return (await files.load(files.ticket('commit', sha))).files.map(f => [f.path, f.lines.at(-1)]) }
  commit('chart.txt', 'a\n', 'Draw'); const first = commit('chart.txt', 'bad\n', 'Move'), good = commit('chart.txt', 'good\n', 'Move again')
  git('replace', '--force', first, good)
  assert.deepEqual(await show(first), [['chart.txt', '+bad']])
  git('replace', '-d', first)
  // As if it had come right after itself, so that nothing in it would be a change.
  fs.writeFileSync(join(root, '.git/info/grafts'), `${good} ${git('commit-tree', good + '^{tree}', '-m', 'The same')}\n`)
  assert.deepEqual(await show(good), [['chart.txt', '+good']])
})
test('a commit and a branch open as what they change', async t => {
  const { root, git, commit } = repo(t)
  const first = commit('chart one.txt', 'a\nb\n', 'Draw the chart\n\nBy the tide.')
  git('checkout', '-qb', 'work/tide')
  commit('chart one.txt', 'a\nc\n', 'Move the buoy')
  const files = open(root)
  const refs = [{ kind: 'commit', id: first }, { kind: 'commit', id: first.slice(0, 9) }, { kind: 'branch', id: 'work/tide' },
    { kind: 'commit', id: 'f'.repeat(40) }, { kind: 'branch', id: 'gone' }, { kind: 'commit', id: '--all' }, { kind: 'branch', id: '../main' }, { kind: 'url', id: 'https://example.com' }]
  assert.equal(files.ticket('commit', first), undefined, 'nothing opens before Git was asked')
  await files.find(refs)
  assert.deepEqual(refs.map(r => !!files.ticket(r.kind, r.id)), [true, true, true, false, false, false, false, false])

  const one = await files.load(files.ticket('commit', first))
  assert.equal(one.title, 'Draw the chart')
  assert.equal(one.sha, first)
  assert.match(one.message, /By the tide\./)
  assert.deepEqual(one.files.map(f => [f.path, f.added, f.deleted]), [['chart one.txt', 2, 0]], 'the first commit too')
  const branch = await files.load(files.ticket('branch', 'work/tide'))
  assert.equal(branch.note, 'Changes that aren’t in main')
  assert.deepEqual(branch.files[0].lines, ['@@ -1,2 +1,2 @@', ' a', '-b', '+c'])

  git('checkout', '-q', 'main'); git('merge', '-q', 'work/tide')
  assert.deepEqual((await files.load('branch work/tide')).files, [])
  git('branch', '-D', 'work/tide')
  assert.equal(await files.load('branch work/tide'), null, 'a branch deleted since says so')
  await files.find(refs)
  assert.equal(files.ticket('branch', 'work/tide'), undefined)
})

test('a file opens as text, or in its own app, only from the Ship\'s repository', async t => {
  const { base, root } = repo(t)
  const asked = []
  const files = open(root, async path => { asked.push(path); return path.endsWith('.pdf') ? 'No app' : '' })
  const put = (at, data) => { fs.writeFileSync(at, data); return at }
  const log = put(join(root, 'run.log'), 'ok 1\n'), png = put(join(root, 'a.png'), 'x'), pdf = put(join(root, 'a.pdf'), 'x')
  const tool = put(join(root, 'tool.command'), Buffer.from([1, 0, 2])), out = put(join(base, 'secret.txt'), 'x')
  fs.symlinkSync(out, join(root, 'link.txt'))
  assert.deepEqual(await files.load(files.ticket('file', log)), { title: 'run.log', text: 'ok 1\n' })
  assert.deepEqual(await files.load(files.ticket('file', 'run.log')), { title: 'run.log', text: 'ok 1\n' })
  assert.deepEqual(await files.load(files.ticket('file', png)), { opened: true })
  assert.equal(await files.load(files.ticket('file', pdf)), null, 'an app that didn\'t open it is not success')
  assert.deepEqual(asked, [png, pdf])
  for (const id of [tool, out, join(root, 'link.txt'), '../secret.txt', root, join(root, 'missing'), 'a\0b'])
    assert.equal(files.ticket('file', id), undefined, id)
  assert.equal(await files.load('file ' + out), null, 'nothing without a ticket')
  const big = put(join(root, 'big.txt'), 'x'.repeat(1024 * 1024 + 5))
  const cut = await files.load(files.ticket('file', big))
  assert.equal(cut.cut, true)
  assert.equal(cut.text.length, 1024 * 1024)
  fs.rmSync(log)
  assert.equal(await files.load('file ' + log), null)
})

test('without a Git repository nothing breaks', async t => {
  const base = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'evidence-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  for (const files of [open(base), open(undefined)]) {
    await files.find([{ kind: 'commit', id: 'abcdef1' }])
    assert.equal(files.ticket('commit', 'abcdef1'), undefined)
    assert.equal(files.ticket('file', 'x'), undefined)
  }
})
