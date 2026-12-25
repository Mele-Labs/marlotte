'use strict'
// What the crew changed, kept when it reports a result, and read back for the owner to judge.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { AS_NAMED, keep, reader, refTo, resultsOf, shared, under, workOf } = require('../work.cjs')

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
function setup(t) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'marlotte-work-test-')))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const project = path.join(base, 'project'), copy = path.join(base, 'copy')
  const git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=Crew', '-c', 'user.email=crew@localhost', ...args], { encoding: 'utf8' }).trim()
  const write = (dir, name, body) => fs.writeFileSync(path.join(dir, name), body)
  fs.mkdirSync(project)
  git(project, 'init', '-q', '-b', 'main')
  for (const [name, body] of [['.gitignore', 'secret.txt\n'], ['a.txt', 'one\n'], ['b.txt', 'two\n']]) write(project, name, body)
  git(project, 'add', '.'); git(project, 'commit', '-qm', 'Start')
  git(project, 'worktree', 'add', '-q', '-b', 'crew', copy)
  // The files of one kept commit, as the journal gives them to the screen.
  const shown = async sha => { const r = reader(() => [project]), refs = [refTo(sha)]; await r.find([{ refs }]); return { r, got: r.of(refs) } }
  const counts = got => got.files.map(f => `${f.path} +${f.added} -${f.deleted}`)
  return { project, copy, git, write, shown, counts }
}

test('each result holds what changed since the last one, committed or not, and the copy stays as it was', async t => {
  const { project, copy, git, write, shown, counts } = setup(t)
  write(copy, 'a.txt', 'one\nmore\n'); git(copy, 'commit', '-qam', 'Crew’s own commit')
  write(copy, 'b.txt', 'three\n'); git(copy, 'add', 'b.txt')
  write(copy, 'new.txt', 'new\n'); write(copy, 'shot.png', PNG); write(copy, 'secret.txt', 'hidden\n')
  const state = () => [git(copy, 'status', '--porcelain'), git(copy, 'rev-parse', 'HEAD'), git(copy, 'branch', '--list'), git(copy, 'diff', '--cached')]
  const before = state()
  const one = await keep(copy, project)
  assert.deepEqual(state(), before)

  const first = await shown(one)
  assert.deepEqual(counts(first.got), ['a.txt +1 -0', 'b.txt +1 -1', 'new.txt +1 -0', 'shot.png +0 -0'], 'What Git ignores is left out')
  assert.equal(first.got.first, true)
  assert.match(await first.r.picture(first.got.pictures[0].ticket), /^data:image\/png;base64,iVBOR/)
  assert.equal(await first.r.picture(`work-${one}:a.txt`), null, 'Only a picture that is shown is given')

  write(copy, 'b.txt', 'three\nfour\n')
  const two = await keep(copy, project)
  const second = await shown(two)
  assert.deepEqual([counts(second.got), second.got.first], [['b.txt +1 -0'], undefined])
  // Written over before it was committed, what was kept isn't all there, so it goes on from what was, and is named.
  write(copy, 'b.txt', 'five\nfour\n')
  const three = await keep(copy, project), third = await shown(three)
  assert.deepEqual([counts(third.got), third.got.first, new Set(await under(project, three))], [['b.txt +2 -1', 'new.txt +1 -0', 'shot.png +0 -0'], undefined, new Set([one, two])])
  // Gone from the Mac, the copy's results are still there.
  git(project, 'worktree', 'remove', '--force', copy)
  assert.deepEqual(counts((await shown(one)).got).length, 4)
})

test('a result with nothing changed says so, and work outside a copy of its own keeps nothing', async t => {
  const { project, copy, shown } = setup(t)
  assert.deepEqual((await shown(await keep(copy, project))).got.files, [])
  assert.equal(await keep(project, project), undefined)
  assert.equal(await keep(undefined, project), undefined)
})

test('work that can’t be read is called missing, and a long change is cut and says so', async t => {
  const { project, copy, write, shown } = setup(t)
  assert.deepEqual((await shown('0'.repeat(40))).got, { missing: true })
  for (const id of ['marlotte:work/../../etc', 'marlotte:work/--all', 'https://example.com/' + '0'.repeat(40)]) assert.equal(workOf([{ kind: 'url', id }]), undefined)
  write(copy, 'long.txt', 'line\n'.repeat(1000))
  const { got } = await shown(await keep(copy, project))
  assert.deepEqual([got.files[0].lines.length, got.files[0].added, got.cut], [400, 1000, true])
})

test('no program that a copy names is run by a Git with these settings, unless it is asked for by name', t => {
  const { copy, git, write } = setup(t), ran = path.join(copy, '..', 'ran'), hooks = path.join(copy, '..', 'hooks')
  fs.mkdirSync(hooks); for (const name of ['watch', 'post-checkout']) fs.writeFileSync(path.join(hooks, name), `#!/bin/sh\necho ${name} >> '${ran}'\n`, { mode: 0o700 })
  git(copy, 'config', 'core.hooksPath', hooks); git(copy, 'config', 'core.fsmonitor', path.join(hooks, 'watch')); write(copy, 'a.txt', 'more\n')
  const read = (env, ...args) => { fs.rmSync(ran, { force: true }); execFileSync('/usr/bin/git', ['-C', copy, ...args], { env: { ...process.env, ...env }, stdio: 'ignore' }); return fs.existsSync(ran) ? fs.readFileSync(ran, 'utf8') : '' }
  // They do run without.
  for (const args of [['status'], ['ls-files', '-co', '--exclude-standard']]) assert.match(read({}, ...args), /watch/)
  assert.match(read({}, 'checkout', '-q', '--detach'), /post-checkout/)
  for (const args of [['status'], ['ls-files', '-co', '--exclude-standard'], ['checkout', '-q', '--detach']]) assert.equal(read(AS_NAMED, ...args), '')
  assert.match(read(AS_NAMED, '-c', 'core.hooksPath=' + hooks, 'checkout', '-q', '--detach'), /post-checkout/)
})

test('files a result shares with an earlier one that isn’t accepted are named, and only where they are the same', async t => {
  const { project, copy, git, write, shown } = setup(t), other = path.join(project, '../other')
  write(copy, 'new.txt', 'new\n'); write(copy, 'a.txt', 'one\nmore\n'); const one = (await shown(await keep(copy, project))).got
  // Copied over by hand, so nothing in Git says where it came from.
  git(project, 'worktree', 'add', '-q', '-b', 'other', other); write(other, 'new.txt', 'new\n'); write(other, 'a.txt', 'one\nelse\n'); write(other, 'c.txt', 'c\n'); const two = (await shown(await keep(other, project))).got
  const at = (first, second) => { const steps = [{ title: 'One', assignment: { handback: { seq: 1, work: one }, ...first } }, { title: 'Two', assignment: { handback: { seq: 2, work: two }, ...second } }]; shared(steps); return steps.map(s => s.assignment.handback.work.as) }
  assert.deepEqual(at(), [undefined, [{ title: 'One', files: ['new.txt'] }]])
  assert.deepEqual([at({ accepted: {} }), at({}, { accepted: {} })], [[undefined, undefined], [undefined, undefined]])
  assert.equal(two.as, undefined, 'what was read stays as it is')
  // A few common lines are said too, by the step that has them, and once.
  const id = c => [{ kind: 'url', id: 'marlotte:work/' + c.repeat(40) }], few = { ...two, few: ['a'.repeat(40)] }
  assert.deepEqual(at({ handback: { seq: 1, refs: id('a'), work: { ...one, files: [] } } }, { handback: { seq: 2, refs: id('b'), work: few } }), [undefined, [{ title: 'One', files: [] }]])
  assert.deepEqual(at({ handback: { seq: 1, refs: id('a'), work: one } }, { handback: { seq: 2, refs: id('b'), work: few } }), [undefined, [{ title: 'One', files: ['new.txt'] }]])
  assert.deepEqual(at({ accepted: {}, handback: { seq: 1, refs: id('a'), work: one } }, { handback: { seq: 2, refs: id('b'), work: few } }), [undefined, undefined])
  assert.deepEqual(at({ handback: { seq: 1, work: { ...one, cut: true } } }), [undefined, undefined])
  // Also once that step was done over, by whoever did it: what it had before is still its work.
  const all = [['assignment', 'a1', { step: 's1' }], ['handback', 'h1', { assignment: 'a1' }, id('a')], ['assignment', 'a2', { step: 's1' }], ['handback', 'h3', { assignment: 'a2' }, id('c')], ['assignment', 'a3', { step: 's2' }], ['handback', 'h2', { assignment: 'a3' }, id('b')]].map(([kind, id, body, refs]) => ({ kind, id, body, refs }))
  const steps = [{ title: 'One', assignment: { handback: { entry: 'h3', seq: 3, refs: id('c'), work: { ...one, files: [] } } } }, { title: 'Two', assignment: { handback: { entry: 'h2', seq: 2, refs: id('b'), work: few } } }]
  shared(steps, h => resultsOf(all, h.entry === 'h2' ? 's2' : 's1')); assert.deepEqual(steps.map(s => s.assignment.handback.work.as), [undefined, [{ title: 'One', files: [] }]])
})
