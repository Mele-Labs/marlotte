'use strict'
// node --test desktop/tests/kept-work.cjs. What is kept of a copy says only what the copy has, whatever the crew did to
// its branch, and what it has of other work is still told. With real Git, up to the project.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { earlier, few, keep, lost, reader, refTo, truly, under } = require('../work.cjs')
const { world, repo, until, git, MATE, ONE, TWO } = require('./fixtures/handing-over.cjs')

const START = Array.from({ length: 12 }, (_, i) => `line ${i}\n`).join('')
const edit = (n, text) => START.replace(`line ${n}\n`, text + '\n')
const read = (dir, file) => { try { return fs.readFileSync(join(dir, file), 'utf8') } catch { return undefined } }
// A project with a file both steps can change, and the crew's copy of it.
function setup(name) {
  const r = repo('kept ' + name), { project, copy } = r
  fs.writeFileSync(join(project, 'main.txt'), START); git(project, 'add', 'main.txt'); git(project, 'commit', '-qm', 'Main'); git(copy, 'merge', '-q', 'main')
  const write = files => { for (const [file, text] of Object.entries(files)) text === null ? fs.rmSync(join(copy, file)) : fs.writeFileSync(join(copy, file), text) }
  const commit = (files, words = 'Crew') => { write(files); git(copy, 'add', '-A'); git(copy, 'commit', '-qm', words) }
  return { ...r, write, commit, kept: redo => keep(copy, project, redo), fresh: name => git(copy, 'checkout', '-q', '-f', '-b', name, 'main'),
    changed: sha => git(project, 'diff', '--name-only', sha + '^1', sha).split('\n').filter(Boolean), has: (sha, of) => git(project, 'merge-base', sha, of) === of }
}
const shownOf = async (project, sha) => { const r = reader(() => [project]), refs = [refTo(sha)]; await r.find([{ refs }]); return r.of(refs) }
const A = { 'a1.txt': 'alpha one\n', 'a2.txt': 'alpha two\n' }, B = { 'b.txt': 'bravo\n' }

test('a branch made anew from the project is kept without what was left behind, committed or not, and that stays in Git', async () => {
  for (const [how, leave] of Object.entries({
    'committed': r => { r.commit(A) },
    'only in its files': r => { r.write(A) },
    'partly committed': r => { r.commit({ 'a1.txt': A['a1.txt'] }); r.write({ 'a2.txt': A['a2.txt'] }) },
    'in a file both change': r => { r.commit({ ...A, 'main.txt': edit(2, 'alpha here') }) },
    'in the very line both change': r => { r.commit({ 'main.txt': edit(6, 'alpha here') }) },
  })) {
    const r = setup('anew ' + how); leave(r); const one = await r.kept()
    git(r.copy, 'stash', '-q', '-u'); r.fresh('second'); r.commit({ ...B, 'main.txt': edit(6, 'bravo here') }); const two = await r.kept()
    assert.deepEqual([r.has(two, one), r.changed(two), await under(r.project, two)], [false, ['b.txt', 'main.txt'], []], how)
    assert.equal((await shownOf(r.project, two)).first, true)
    // Nothing but Marlotte's own refs holds it now.
    git(r.copy, 'branch', '-q', '-D', 'engineer-1'); git(r.copy, 'stash', 'clear'); git(r.project, 'reflog', 'expire', '--expire=now', '--all'); git(r.project, 'gc', '-q', '--prune=now')
    assert.equal(git(r.project, 'cat-file', '-t', one), 'commit', how); assert.ok(git(r.project, 'for-each-ref', '--format=%(objectname)', 'refs/marlotte/work/*').split('\n').includes(one), how)
  }
})
test('a ref of Marlotte’s that points at a branch of the owner’s never moves that branch', async () => {
  const r = setup('pointed'), ref = 'refs/marlotte/work/' + require('node:path').basename(r.copy), was = git(r.project, 'rev-parse', 'main'); r.commit(A)
  git(r.copy, 'symbolic-ref', ref, 'refs/heads/main'); const one = await r.kept()
  assert.deepEqual([git(r.project, 'rev-parse', 'main'), git(r.project, 'rev-parse', ref), git(r.project, 'status', '--porcelain', '-uno')], [was, one, ''])
})
test('the same copy set back to the project keeps nothing of what was there', async () => {
  const r = setup('reset'); r.commit(A); const one = await r.kept()
  git(r.copy, 'reset', '-q', '--hard', 'main'); r.write(B); const two = await r.kept()
  assert.deepEqual([r.has(two, one), r.changed(two), await under(r.project, two)], [false, ['b.txt'], []])
})
test('work written anew on its branch is still the same work, and a later step on it is told to be', async () => {
  for (const [how, again] of Object.entries({
    amended: r => { r.write({ 'a1.txt': 'alpha one\nput right\n' }); git(r.copy, 'commit', '-qa', '--amend', '-m', 'Again') },
    'amended in one of several lines': r => { r.write({ 'a2.txt': 'alpha two\nput right\n' }); git(r.copy, 'commit', '-qa', '--amend', '-m', 'Again') },
    rebased: r => { fs.writeFileSync(join(r.project, 'his.txt'), 'his\n'); git(r.project, 'add', 'his.txt'); git(r.project, 'commit', '-qm', 'His'); git(r.copy, 'rebase', '-q', 'main') },
    squashed: r => { r.commit({ 'a3.txt': 'alpha three\n' }); git(r.copy, 'reset', '-q', '--soft', 'main'); git(r.copy, 'commit', '-qm', 'All') },
  })) {
    const r = setup('rewritten ' + how); r.commit(A); const one = await r.kept(); again(r); const two = await r.kept()
    assert.deepEqual([r.has(two, one), await under(r.project, two), r.changed(two).length < 2], [true, [one], true], how)
    assert.ok(!r.changed(two).includes('his.txt'), 'the project’s own work isn’t the crew’s')
    r.commit(B); assert.deepEqual([r.changed(await r.kept())], [['b.txt']], how)
  }
})
test('a part of other work that a copy has is told, and its history doesn’t claim the rest', async () => {
  const r = setup('part'); r.commit({ 'a1.txt': A['a1.txt'] }); const pick = git(r.copy, 'rev-parse', 'HEAD'); r.commit({ 'a2.txt': A['a2.txt'] }); const one = await r.kept()
  r.fresh('second'); git(r.copy, 'cherry-pick', pick); git(r.copy, 'commit', '-q', '--amend', '-m', 'Mine'); r.commit(B); const two = await r.kept()
  assert.deepEqual([r.has(two, one), r.changed(two), await under(r.project, two)], [false, ['a1.txt', 'b.txt'], [one]])
  r.commit({ 'c.txt': 'charlie\n' }); const three = await r.kept(); assert.deepEqual([r.changed(three), new Set(await under(r.project, three))], [['c.txt'], new Set([one, two])])
  git(r.project, 'merge', '-q', '--no-ff', '-m', 'in', one); assert.deepEqual(await under(r.project, two), [])
})
test('uncommitted work is still there once it is committed, and carried to a new branch it is told', async () => {
  const s = setup('committed since'); s.write(A); const first = await s.kept(); s.commit(B); const then = await s.kept(); assert.deepEqual([s.changed(then), await under(s.project, then)], [['b.txt'], [first]])
  // Only what was never committed is gone, so it goes on from what was.
  const p = setup('partly gone'); p.commit({ 'a1.txt': A['a1.txt'] }); p.write({ 'junk.txt': 'junk\n' }); const had = await p.kept(); p.write({ 'junk.txt': null }); p.commit(B); const now = await p.kept()
  assert.deepEqual([p.changed(now), p.has(now, had), await under(p.project, now), (await shownOf(p.project, now)).first], [['b.txt'], false, [had], undefined])
  const r = setup('carried'); r.write(A); const one = await r.kept(); git(r.copy, 'checkout', '-q', '-b', 'second'); r.write(B); const two = await r.kept()
  assert.deepEqual([r.changed(two), await under(r.project, two)], [['b.txt'], [one]])
})
test('gone to another branch and back, each goes on from its own last result', async () => {
  const r = setup('back'); r.commit(A); const one = await r.kept(); r.fresh('second'); r.commit(B); const two = await r.kept()
  git(r.copy, 'checkout', '-q', 'engineer-1'); r.commit({ 'a1.txt': 'alpha one\nput right\n' }); const three = await r.kept()
  assert.deepEqual([r.changed(three), r.has(three, one), r.has(three, two), await under(r.project, three)], [['a1.txt'], true, false, [one]])
  git(r.copy, 'checkout', '-q', 'second'); r.commit({ 'b.txt': 'bravo\nmore\n' }); const four = await r.kept()
  assert.deepEqual([r.changed(four), r.has(four, two), r.has(four, one), await under(r.project, four)], [['b.txt'], true, false, [two]])
  assert.equal(await truly(r.project, four), four)
})
test('with the project merged into the copy in between, only the crew’s own changes are shown', async () => {
  for (const anew of [false, true]) {
    const r = setup('merged ' + anew); r.commit(A); const one = await r.kept(); if (anew) { r.fresh('second'); r.commit(B) }
    fs.writeFileSync(join(r.project, 'his.txt'), 'his\n'); git(r.project, 'add', 'his.txt'); git(r.project, 'commit', '-qm', 'His'); git(r.copy, 'merge', '-q', '-m', 'up', 'main'); if (!anew) r.commit(B)
    const two = await r.kept(); assert.deepEqual([r.changed(two), r.has(two, one)], [['b.txt'], !anew])
  }
})
test('what the crew took out on top of its own commits is its doing', async () => {
  const r = setup('taken'); r.commit(A); const one = await r.kept(); r.commit({ 'a1.txt': null }); const two = await r.kept()
  assert.deepEqual([r.has(two, one), r.changed(two), await truly(r.project, two)], [true, ['a1.txt'], two])
})

test('work that was written over in part is named, and never followed, committed or not', async () => {
  // Following any of these said that lines were there which aren't. The step's own next result still takes the place of the first.
  for (const [how, over] of Object.entries({
    'uncommitted': r => { r.write({ 'a.txt': 'alpha one\nput right\n' }) },
    'amended': r => { r.write({ 'a.txt': 'alpha one\nput right\n' }); git(r.copy, 'commit', '-qa', '--amend', '-m', 'Again') },
    'only one common line, uncommitted': r => { r.write({ 'a.txt': null, 'main.txt': edit(9, 'bravo here\n} else {') }) },
  })) {
    const r = setup('over ' + how), first = { 'a.txt': 'alpha one\nalpha two\n', 'main.txt': edit(2, 'alpha here\n} else {') }
    if (how === 'amended') r.commit(first); else r.write(first)
    const one = await r.kept(); over(r); const two = await r.kept()
    assert.deepEqual([r.has(two, one), await under(r.project, two)], [false, [one]], how)
  }
})
test('a step done over is compared with its own earlier result, however little is left of that', async () => {
  const over = { 'count.txt': 'There are 3 notes.\n' }, first = { 'count.txt': '3\n', 'notes.txt': 'one\nTWO\n' }
  for (const [how, again] of Object.entries({
    'its one line written over': r => { r.write(over) },
    'committed since': r => { r.commit(over) },
    'amended': r => { r.write(over); git(r.copy, 'commit', '-qa', '--amend', '-m', 'Again') },
  })) {
    const r = setup('over again ' + how); if (how === 'amended') r.commit(first); else r.write(first)
    const one = await r.kept(); again(r); const two = await r.kept([one])
    assert.deepEqual([r.has(two, one), r.changed(two), await under(r.project, two), await truly(r.project, two)], [true, ['count.txt'], [one], two], how)
    assert.equal((await shownOf(r.project, two)).first, undefined, how)
    // In the project it replaces the first, and that isn't work the project lost.
    git(r.project, 'merge', '-q', '--no-ff', '-m', 'in', two); assert.deepEqual([read(r.project, 'count.txt'), await lost(r.project, one, 'main')], [over['count.txt'], false], how)
    // Another step that writes over it in the same way goes on from neither.
    if (how === 'its one line written over') { r.write({ 'count.txt': 'Many\n' }); const other = await r.kept(); assert.deepEqual([r.has(other, one), r.has(other, two)], [false, false]) }
  }
  // Three times over, and the copy set back in between: still only what changed since the last.
  const r = setup('over reset'); r.commit({ ...A, 'count.txt': '3\n' }); const one = await r.kept(); git(r.copy, 'reset', '-q', '--hard', 'main'); r.write({ ...A, 'count.txt': 'Three\n' }); const two = await r.kept([one])
  git(r.copy, 'checkout', '-q', '-f', '-b', 'again', 'main'); r.write({ ...A, 'count.txt': 'Three in all\n' }); const three = await r.kept([one, two])
  assert.deepEqual([r.has(two, one), r.changed(two), r.has(three, two), r.changed(three), await truly(r.project, three)], [true, ['count.txt'], true, ['count.txt'], three])
})
test('a step done over takes nothing of another step with it unnamed, whether that lies under it or on top', async () => {
  // Under it, and still there: followed, and named as waiting. Written over: not followed, and named.
  for (const gone of [false, true]) {
    const r = setup('over under ' + gone); r.write({ 'a.txt': 'alpha one\nalpha two\n' }); const other = await r.kept(); r.write({ 'count.txt': '3\n' }); const one = await r.kept()
    r.write({ 'count.txt': 'Three\n', ...(gone ? { 'a.txt': 'alpha one\n' } : {}) }); const two = await r.kept([one]), names = await under(r.project, two)
    assert.deepEqual([r.has(two, one), r.has(two, other), names.includes(other), await truly(r.project, two)], [!gone, !gone, true, two])
    if (!gone) assert.deepEqual(r.changed(two), ['count.txt'])
  }
  // On top, by a third step: kept if it is all there, and named. Left behind in a copy set back, it isn't claimed.
  for (const back of [false, true]) {
    const r = setup('over on top ' + back); r.write({ 'count.txt': '3\n' }); const one = await r.kept(); r.write({ 'c.txt': 'charlie one\ncharlie two\n' }); const third = await r.kept()
    if (back) r.write({ 'c.txt': null }); r.write({ 'count.txt': 'Three\n' }); const two = await r.kept([one])
    assert.deepEqual([r.has(two, one), r.has(two, third), r.changed(two), (await under(r.project, two)).includes(third), await truly(r.project, two)], [true, !back, ['count.txt'], !back, two])
  }
  // With an unaccepted step beneath that the copy was set back from, nothing of it is claimed.
  const r = setup('over reset under'); r.commit(A); const other = await r.kept(); r.commit({ 'count.txt': '3\n' }); const one = await r.kept()
  git(r.copy, 'reset', '-q', '--hard', 'main'); r.write({ 'count.txt': 'Three\n' }); const two = await r.kept([one])
  assert.deepEqual([r.has(two, other), r.has(two, one), r.changed(two), await under(r.project, two)], [false, false, ['count.txt'], []])
  // One kept in some other project is no trouble.
  assert.equal(await r.kept(['0'.repeat(40)]).then(sha => r.has(sha, two)), true)
})
test('a step done over from before what it was made on takes nothing of the project out', async () => {
  const his = p => { fs.writeFileSync(join(p, 'his.txt'), 'his\n'); fs.writeFileSync(join(p, 'main.txt'), edit(9, 'his line')); git(p, 'add', 'his.txt', 'main.txt'); git(p, 'commit', '-qm', 'His') }
  // The owner's own commits, under a result that was sent back.
  const r = setup('over older'), old = git(r.project, 'rev-parse', 'main'); his(r.project); git(r.copy, 'merge', '-q', '--ff-only', 'main')
  r.commit({ 'b.txt': 'b1\nb2\n' }); const one = await r.kept(); git(r.copy, 'checkout', '-q', '-b', 'again', old); r.commit({ 'b.txt': 'b9\n' }); const two = await r.kept([one])
  assert.deepEqual([r.has(two, one), r.changed(two), await truly(r.project, two)], [false, ['b.txt'], two])
  git(r.project, 'merge', '-q', '--no-ff', '-m', 'in', two); assert.deepEqual([read(r.project, 'his.txt'), read(r.project, 'main.txt'), read(r.project, 'b.txt')], ['his\n', edit(9, 'his line'), 'b9\n'])
  // Work of the step's own that was accepted and is in, asked for once more, up to the project.
  const q = setup('over accepted'), w = world({ steps: [ONE], project: q.project }), before = git(q.project, 'rev-parse', 'main'); w.crew['first-mate'].busy = undefined; w.approve(); await w.go(); await until(() => w.told('engineer').length)
  q.commit({ ...A, 'keep.txt': 'k\n' }); const first = await q.kept(); w.does('s1', [refTo(first)]); w.accept('s1'); await w.until(() => w.hand('s1').hand?.placed)
  w.plan([{ ...ONE, status: 'running' }], MATE); w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'engineer' } }); git(q.copy, 'checkout', '-q', '-b', 'older', before); q.commit({ 'c.txt': 'c\n' })
  const again = await q.kept([first]); assert.deepEqual([q.has(again, first), q.changed(again)], [false, ['c.txt']])
  w.report('s1', 'tides', [refTo(again)]); w.mark('s1', 'done'); w.accept('s1'); await w.until(() => read(q.project, 'c.txt') && w.hand('s1').hand?.placed)
  assert.deepEqual(['a1.txt', 'a2.txt', 'keep.txt'].map(f => !!read(q.project, f)), [true, true, true])
  // What was accepted is no earlier try of the step, and what was sent back is.
  const all = [{ id: 'a', kind: 'assignment', body: { step: 's1' } }, ...[['h1', one], ['h2', two]].map(([id, sha]) => ({ id, kind: 'handback', body: { assignment: 'a' }, refs: [refTo(sha)] }))]
  assert.deepEqual([earlier(all, 's1'), earlier(all, 's1', { of: () => ({ on: all[1] }) }), earlier(all, 's2')], [[one, two], [two], []])
})
test('an edit to the same length, in the second the copy’s index was written, is kept', async () => {
  const at = Math.floor(Date.now() / 1000) - 5
  // Git's own index then has the times of that second, and what is written after looks no different to it but for the time.
  for (const [index, edited] of [[.2, .7], [.2, .2], [.7, .7006]]) {
    const r = setup(`racy ${index} ${edited}`), file = join(r.copy, 'n.txt'); git(r.copy, 'config', 'core.trustctime', 'false')
    fs.writeFileSync(file, 'one\n'); fs.utimesSync(file, at + .1, at + .1); git(r.copy, 'add', '-A'); git(r.copy, 'commit', '-qm', 'C'); const own = git(r.copy, 'rev-parse', '--path-format=absolute', '--git-path', 'index')
    fs.utimesSync(own, at + index, at + index); fs.writeFileSync(file, 'two\n'); fs.utimesSync(file, at + edited, at + edited)
    assert.equal(git(r.copy, 'show', await r.kept() + ':n.txt'), 'two', `${index} ${edited}`)
  }
})
test('work moved and edited is named, and two new files that only begin alike aren’t', async () => {
  const body = name => Array.from({ length: 8 }, (_, i) => `${name} ${i}\n`).join(''), head = "const test = require('node:test')\n"
  for (const committed of [false, true]) {
    const r = setup('moved ' + committed); r[committed ? 'commit' : 'write']({ 'a.js': head + body('alpha') }); const one = await r.kept()
    if (committed) git(r.copy, 'reset', '-q', '--soft', 'main')
    r.commit({ 'a.js': null, 'b.js': head + body('alpha') + 'more\n' }); assert.deepEqual(await under(r.project, await r.kept()), [one], String(committed))
    r.fresh('second'); r.commit({ 'c.js': head + body('charlie') }); assert.deepEqual(await under(r.project, await r.kept()), [])
  }
})
test('what the crew writes in a commit starts nothing, writes nothing and stops nothing', async () => {
  const out = join(require('node:os').tmpdir(), 'kept-work-wrote-' + process.pid), r = setup('message'); r.commit(A); const one = await r.kept(); r.fresh('second')
  const lines = ['Has some of --output=' + out, 'Has some of HEAD', 'Has some of ' + '0'.repeat(40), 'Has some of ' + git(r.project, 'rev-parse', 'main'), 'Took out some of --output=' + out, 'Took out some of ' + '0'.repeat(40), 'Made right from ' + one, 'Made right from --output=' + out, 'Made right from ' + '0'.repeat(40)]
  for (const line of lines) { r.write(B); fs.appendFileSync(join(r.copy, 'n.txt'), 'n\n'); git(r.copy, 'add', '-A'); git(r.copy, 'commit', '-qm', 'Work reported to Marlotte', '-m', line) }
  const said = git(r.copy, 'log', '--format=%H', '--grep=^Work reported', 'main..second').split('\n'), two = await r.kept()
  // They are commits no Voyage knows of, and stand for no other.
  assert.deepEqual([new Set(await under(r.project, two)), fs.existsSync(out)], [new Set(said), false])
})
test('no merge program that the project’s settings name is started while work is kept', async () => {
  const r = setup('program'), ran = join(r.project, '..', 'program-ran'); fs.writeFileSync(join(r.project, '.git/info/attributes'), '*.txt merge=mine\n'); git(r.project, 'config', 'merge.mine.driver', `touch '${ran}'`)
  r.commit({ 'main.txt': edit(2, 'alpha here') }); await r.kept(); fs.writeFileSync(join(r.project, 'main.txt'), edit(9, 'his')); git(r.project, 'commit', '-qam', 'His')
  // The crew's own Git, as it was set up, does.
  git(r.copy, 'merge', '-q', '-m', 'up', 'main'); assert.ok(fs.existsSync(ran)); fs.rmSync(ran); fs.writeFileSync(join(r.copy, 'main.txt'), edit(2, 'alpha here').replace('line 9\n', 'his\n')); git(r.copy, 'commit', '-qam', 'Both')
  assert.deepEqual([r.changed(await r.kept()), fs.existsSync(ran)], [[], false])
})
test('work taken out on purpose in a commit isn’t lost, whatever came of the branch after', async () => {
  const r = setup('purpose'); r.commit({ ...A, 'a3.txt': 'alpha three\n' }); const one = await r.kept(); r.commit({ 'a1.txt': null }); await r.kept()
  git(r.copy, 'reset', '-q', '--soft', 'main'); git(r.copy, 'commit', '-qm', 'All'); const three = await r.kept()
  git(r.project, 'merge', '-q', '--no-ff', '-m', 'in', three); assert.deepEqual([r.has(three, one), await lost(r.project, one, 'main')], [true, false])
})

// ---- Up to the project ----
// The way it was kept before: always after the last one, whatever the copy has.
const wrongly = (r, last) => { git(r.copy, 'add', '-A'); const sha = git(r.copy, 'commit-tree', git(r.copy, 'write-tree'), '-p', last, '-p', git(r.copy, 'rev-parse', 'HEAD'), '-m', 'Work reported to Marlotte'); git(r.copy, 'update-ref', 'refs/marlotte/work/engineer-1', sha, last); return sha }
async function two(name, second, files = {}) {
  const r = setup(name), w = world({ steps: [ONE, TWO, ...files.more ?? []], project: r.project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  r.commit({ ...A, ...files.a }); const one = await r.kept(); w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(one)]); w.mark('s1', 'done')
  r.fresh('second'); r.commit({ ...B, ...files.b }); const other = second ? second(r, one) : await r.kept()
  w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'engineer' } }); w.report('s2', 'tides', [refTo(other)]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'
  return { r, w, one, other, there: () => ['a1.txt', 'a2.txt', 'b.txt'].map(f => read(r.project, f) !== undefined), in: id => w.until(() => w.hand(id).hand?.placed) }
}
test('independent work goes in alone, in either order, and the project has both, also where it was kept wrongly before', async () => {
  for (const [how, second] of [['now', undefined], ['before', wrongly]]) for (const order of [['s2', 's1'], ['s1', 's2']]) {
    const x = await two(`${how} ${order}`, second, { a: { 'main.txt': edit(2, 'alpha here') }, b: { 'main.txt': edit(9, 'bravo here') } })
    x.w.accept(order[0]); await x.in(order[0]); await x.w.rest()
    assert.deepEqual([x.there(), x.w.asks()], [order[0] === 's2' ? [false, false, true] : [true, true, false], []], how)
    x.w.accept(order[1]); await x.in(order[1]); assert.deepEqual(x.there(), [true, true, true], how)
    const main = read(x.r.project, 'main.txt'); assert.ok(main.includes('alpha here') && main.includes('bravo here'), how)
    x.w.start(); await x.in('s1'); await x.in('s2'); assert.equal(git(x.r.project, 'rev-list', '--first-parent', '--merges', '--count', 'HEAD'), '2')
  }
})
test('one kept wrongly shows only its own changes, is the same however often it is put right, and what follows it goes in whole', async () => {
  const r = setup('chain'); r.commit(A); const one = await r.kept(); r.fresh('second'); r.commit(B); const bad = wrongly(r, one), right = await truly(r.project, bad)
  assert.deepEqual([r.has(right, one), r.changed(right), (await shownOf(r.project, bad)).files.map(f => f.path), await under(r.project, right)], [false, ['b.txt'], ['b.txt'], []])
  // Another start of the app, which knows nothing of it.
  const again = require('node:child_process').execFileSync(process.execPath, ['-e', `require(${JSON.stringify(require.resolve('../work.cjs'))}).truly(...process.argv.slice(1)).then(console.log)`, r.project, bad], { encoding: 'utf8' }).trim(); assert.equal(again, right)
  r.commit({ 'c.txt': 'charlie\n' }); const next = await r.kept()
  assert.deepEqual([r.changed(next), r.has(next, one), await under(r.project, next)], [['c.txt'], false, [bad]])
  git(r.project, 'merge', '-q', '--no-ff', '-m', 'in', next); git(r.project, 'merge', '-q', '--no-ff', '-m', 'in', one); assert.deepEqual(['a1.txt', 'b.txt', 'c.txt'].map(f => !!read(r.project, f)), [true, true, true])
})
test('accepted work that an earlier merge lost isn’t said to be in: First mate settles it, and then it is', async () => {
  const x = await two('lost', wrongly), { w, r, one } = x, mate = w.crew['first-mate']; mate.busy = undefined
  git(r.project, 'merge', '-q', '--no-ff', '-m', 'As it was put in before', x.other); w.accept('s2'); await x.in('s2'); w.accept('s1')
  await w.until(() => w.told('first-mate').some(t => t.includes('are missing from the project')))
  assert.deepEqual([w.hand('s1').hand.state, w.hand('s1').hand.placed, x.there()], ['clash', false, [false, false, true]])
  const told = mate.thread.at(-1).text, command = /“(git diff .*?--3way)”/.exec(told)[1]; assert.ok(told.includes('a1.txt') && told.includes(one), told)
  assert.equal(w.told('first-mate').filter(t => t.includes('are missing from')).length, 1)
  // One sent under the title it had before counts, so a restart doesn't tell them again.
  mate.thread.at(-1).text = told.replace(/^.*/, '“Send the reminder” isn’t whole in the project'); w.start(); await w.go(); await w.rest()
  assert.deepEqual(w.told('first-mate').filter(t => /are missing from|isn’t whole/.test(t)), ['“Send the reminder” isn’t whole in the project'])
  const own = join(r.project, '.claude/worktrees/first-mate'); git(r.project, 'worktree', 'add', '-q', '-b', 'first-mate', own, 'main')
  require('node:child_process').execSync(command, { cwd: own }); git(own, 'commit', '-qm', 'Back'); const settled = await keep(own, r.project)
  const given = w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'first-mate' } }); w.put('tides', MATE, 'handback', { assignment: given.id, outcome: 'Back.' }, { refs: [refTo(settled)] }); w.accept('s1')
  await x.in('s1'); assert.deepEqual(x.there(), [true, true, true])
})
// What the crew is told to merge is what the work should have been kept as, or merging it takes others' work out of the copy.
const THREE = { id: 's3', title: 'Add sounds', outcome: 'It rings.', role: 'engineer', needs: ['s2'] }
const commitIn = (text, about) => new RegExp(`- ([0-9a-f]{12}), ${about}`).exec(text)?.[1]
async function third(name) {
  const x = await two(name, wrongly, { more: [THREE] }), { w, r } = x, right = await truly(r.project, x.other)
  w.accept('s1'); await x.in('s1'); w.accept('s2'); await x.in('s2'); await w.until(() => w.told('engineer').at(-1) === 'To do: Add sounds')
  return { ...x, right, given: w.crew.engineer.thread.at(-1) }
}
test('a step built on work that was kept wrongly is told the commit that has only that work', async () => {
  const { r, w, other, right, given } = await third('told'), named = commitIn(given.text, 'the accepted work on “Add snooze”')
  assert.equal(named, right.slice(0, 12)); assert.notEqual(named, other.slice(0, 12))
  r.fresh('third'); git(r.copy, 'merge', '-q', '-m', 'What it lacks', named); assert.deepEqual(['a1.txt', 'b.txt'].map(f => !!read(r.copy, f)), [true, true])
  r.commit({ 'c.txt': 'charlie\n' }); const mate = w.crew['first-mate']; w.does('s3', [refTo(await r.kept())]); await w.until(() => w.told('first-mate').some(t => t.includes('“Add sounds”')))
  assert.doesNotMatch(mate.thread.at(-1).text, /aren’t in it/)
})
test('one that was told the commit as it was kept before is still known by it', async () => {
  for (const kept of [true, false]) for (const again of [false, true]) {
    const { r, w, other, right, given } = await third(`old ${kept} ${again}`), mate = w.crew['first-mate']
    given.text = given.text.replace(right.slice(0, 12), other.slice(0, 12)); assert.ok(given.text.includes(other.slice(0, 12)))
    if (kept) {
      // Its own copy goes on from that work, which is now kept as it should have been.
      r.commit({ 'c.txt': 'charlie\n' }); const now = await r.kept(); assert.deepEqual([r.has(now, right), r.has(now, other)], [true, false])
      if (again) w.start()
      git(r.copy, 'merge', '-q', '-m', 'up', 'main'); w.does('s3', [refTo(await r.kept())]); await w.until(() => w.told('first-mate').some(t => t.includes('reported “Add sounds”')))
      assert.doesNotMatch(mate.thread.at(-1).text, /aren’t in it/)
    } else {
      // First mate, who asks where it is, gets the same commit.
      const asked = async () => { const { in_the_project, commit } = await w.h.bring({ voyage: 'tides', step: 's2' }); return [in_the_project, commit] }
      const by = git(r.project, 'log', '-1', '--merges', '--format=%H'); git(r.project, 'revert', '--no-edit', '-m', '1', by)
      if (again) w.start()
      await w.until(() => w.told('first-mate').some(t => t.startsWith('“Add snooze” was left out of the project or taken out since')))
      assert.deepEqual(await asked(), [false, right])
      // Their history written anew, nobody can tell, and the owner says that it is there.
      git(r.project, 'reset', '-q', '--hard', 'HEAD~3'); fs.writeFileSync(join(r.project, 'his.txt'), 'his\n'); git(r.project, 'add', '.'); git(r.project, 'commit', '-qm', 'Anew')
      w.theres.set(w.all.tides.findLast(e => e.kind === 'acceptance').key, new Date(w.now()).toISOString()); w.start()
      assert.deepEqual(await asked(), ['unknown', right])
    }
  }
})
test('a result of someone else’s that the owner sent back is told as it should have been kept', async () => {
  const x = await two('someone else’s', wrongly), { w, r } = x, right = await truly(r.project, x.other)
  w.accept('s1'); await x.in('s1')
  const work = w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'first-mate' } }); w.put('tides', MATE, 'handback', { assignment: work.id, outcome: 'Settled.' }, { refs: [refTo(x.other)] })
  w.back('Shorter.'); w.start(); await w.until(() => w.told('engineer').at(-1) === 'To do: Add snooze')
  assert.equal(commitIn(w.crew.engineer.thread.at(-1).text, 'the result the owner sent back, which First mate made'), right.slice(0, 12))
})
test('told the commit as it was kept before and built without it, First mate is told the one that has only that work', async () => {
  const { r, w, other, right, given } = await third('without'), mate = w.crew['first-mate']
  given.text = given.text.replace(right.slice(0, 12), other.slice(0, 12)); assert.ok(given.text.includes(other.slice(0, 12)))
  git(r.copy, 'checkout', '-q', '-b', 'third', git(r.project, 'rev-list', '--max-parents=0', 'HEAD')); r.commit({ 'c.txt': 'charlie\n' })
  w.does('s3', [refTo(await r.kept())]); await w.until(() => w.told('first-mate').some(t => t.includes('reported “Add sounds”')))
  const { text } = mate.thread.at(-1)
  assert.match(text, /aren’t in it/); assert.equal(commitIn(text, 'the accepted work on “Add snooze”'), right.slice(0, 12)); assert.ok(!text.includes(other.slice(0, 12)))
})
test('two commands added in the same place, each on its own new branch: the second is First mate’s to settle, and neither is lost', async () => {
  const usage = name => ({ 'main.txt': START.replace('line 6\n', `line 6\n  ${name}(args) {\n    if (!args.length) return usage()\n    return ${name}Of(args[0])\n  },\n`) })
  const tests = name => ({ 't.js': "const test = require('node:test')\n" + Array.from({ length: 6 }, (_, i) => `${name}Of ${i}\n`).join('') })
  for (const files of [usage, tests]) for (const order of [['s1', 's2'], ['s2', 's1']]) for (const second of [undefined, wrongly]) {
    const x = await two(`same place ${files.name} ${order} ${!!second}`, second, { a: files('next'), b: files('warn') }), { w, r } = x; w.crew['first-mate'].busy = undefined; w.accept(order[0]); await w.rest(); w.accept(order[1])
    await w.until(() => w.told('first-mate').some(t => t.includes('clashes with the project')))
    const has = read(r.project, 'main.txt') + read(r.project, 't.js'), placed = ['s1', 's2'].filter(id => w.hand(id).hand.placed)
    assert.equal(placed.length, 1); assert.ok(has.includes(placed[0] === 's1' ? 'nextOf' : 'warnOf')); assert.equal(w.hand(placed[0] === 's1' ? 's2' : 's1').hand.state, 'clash')
  }
})
test('a file an earlier step never committed, taken out by the next, is told once it comes in with the first', async () => {
  for (const order of [['s1', 's2'], ['s2', 's1']]) {
    const r = setup('took out ' + order), w = world({ steps: [ONE, TWO], project: r.project }), in_ = id => w.until(() => w.hand(id).hand?.placed); w.crew['first-mate'].busy = undefined; w.approve(); await w.go(); await until(() => w.told('engineer').length)
    r.write({ 'a.js': 'alpha\n' }); w.report('s1', 'tides', [refTo(await r.kept())]); w.mark('s1', 'done'); r.commit({ 'a.js': null, 'c.js': 'c\n' })
    w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'engineer' } }); w.report('s2', 'tides', [refTo(await r.kept())]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'
    w.accept(order[0]); await in_(order[0]); await w.rest(); assert.deepEqual(w.told('first-mate').filter(t => t.includes('is back in the project')), []); w.accept(order[1])
    await w.until(() => w.told('first-mate').some(t => t.includes('removed is back in the project'))); assert.deepEqual([w.hand('s1').hand.placed, w.hand('s2').hand.state], [true, 'clash'])
    // Settled by hand, it is over.
    git(r.project, 'rm', '-q', 'a.js'); git(r.project, 'commit', '-qm', 'Out'); await in_('s2')
  }
})
test('a file taken out by one step and written again by the next is there on purpose once both are in', async () => {
  const [S3, S4, S5] = ['s3', 's4', 's5'].map((id, i) => ({ id, title: ['Show the tide', 'Add snooze', 'Warn'][i], outcome: 'It does.', role: 'engineer' }))
  const r = setup('written again'), w = world({ steps: [S3, S4, S5], project: r.project }), in_ = id => w.until(() => w.hand(id).hand?.placed); w.crew['first-mate'].busy = undefined; w.approve(); await w.go(); await until(() => w.told('engineer').length)
  const tides = 'High at 9:15\n', kept = []
  for (const [id, change] of [['s3', { 'tides.txt': tides }], ['s4', { 'tides.txt': null }], ['s5', { 'tides.txt': tides }]]) {
    r.write(change); fs.writeFileSync(join(r.copy, id + '.txt'), id + '\n'); git(r.copy, 'add', id + '.txt'); git(r.copy, 'commit', '-qm', id); kept.push(await r.kept())
    if (id !== 's3') w.put('tides', MATE, 'assignment', { step: id, holder: { role: 'engineer' } }); w.report(id, 'tides', [refTo(kept.at(-1))]); w.mark(id, 'done')
  }
  w.crew.engineer.state = 'idle'; w.accept('s3'); await in_('s3'); w.accept('s4')
  await w.until(() => w.hand('s4').hand?.why === 'back'); assert.deepEqual([read(r.project, 's4.txt'), read(r.project, 'tides.txt'), w.hand('s4').hand.state], ['s4\n', tides, 'clash'])
  await w.until(() => w.told('first-mate').some(t => t.includes('removed is back in the project')))
  // The last step has it on purpose, so nothing is left to settle.
  w.accept('s5'); await in_('s5'); await in_('s4'); assert.equal(read(r.project, 'tides.txt'), tides)
})
test('a file taken out by one step and only brought back by merging the project is told, until it is out again', async () => {
  const [S3, S4, S5] = ['s3', 's4', 's5'].map((id, i) => ({ id, title: ['Show the tide', 'Add snooze', 'Warn'][i], outcome: 'It does.', role: 'engineer' }))
  const r = setup('back by a merge'), w = world({ steps: [S3, S4, S5], project: r.project }), done = async id => { if (id !== 's3') w.put('tides', MATE, 'assignment', { step: id, holder: { role: 'engineer' } }); w.report(id, 'tides', [refTo(await r.kept())]); w.mark(id, 'done'); w.crew.engineer.state = 'idle' }
  w.crew['first-mate'].busy = undefined; w.approve(); await w.go(); await until(() => w.told('engineer').length); const told = () => w.told('first-mate').filter(t => t.includes('removed is back in the project')).length
  r.write(A); await done('s3'); w.accept('s3'); await w.until(() => w.hand('s3').hand?.placed)
  r.write({ 'a1.txt': null, 'a2.txt': null }); r.commit(B); await done('s4'); git(r.copy, 'merge', '-q', '-m', 'Up', 'main'); r.commit({ 'c.txt': 'c\n' }); await done('s5')
  w.accept('s4'); w.accept('s5'); await w.until(told); assert.deepEqual([w.hand('s4').hand.why, read(r.project, 'a1.txt')], ['back', A['a1.txt']])
  git(r.project, 'rm', '-q', 'a1.txt', 'a2.txt'); git(r.project, 'commit', '-qm', 'Out'); await w.until(() => w.hand('s4').hand?.placed); assert.equal(told(), 1)
})
// Two steps that each tidied the same file in their own way before they added a command, and so wrote a few of the same lines.
const SHOP = "import fs from 'node:fs'\nexport const shops = read('./shops.json')\nexport function list(name) {\n  const all = shops[name]\n  if (!all) throw Error('No shop ' + name)\n  return all.map(([item, price]) => item + ' ' + price)\n}\nif (main(import.meta)) console.log(list(process.argv[2]))\n"
const HEAD = "import fs from 'node:fs'\nexport const shops = read('./shops.json')\nconst row = ([item, price]) => item + ' ' + price\n", MAIN = 'if (main(import.meta)) {\n'
const LIST = 'export function list(name) {\n  const all = shops[name]\n  if (!all) throw Error(\'No shop \' + name)\n'
const CHEAP = HEAD + LIST + "  return all.map(row)\n}\nexport function cheapest(name) {\n  const all = shops[name]\n  const low = Math.min(...all.map(x => x[1]))\n  const one = all.find(x => x[1] === low)\n  const others = all.length - 1\n  return row(one) + ' and more: ' + others\n}\n" + MAIN + "  const [word, name] = process.argv.slice(2)\n  console.log(word === 'cheapest' ? cheapest(name) : list(word))\n}\n"
const OVER = HEAD + 'function allOf(name) {\n  const all = shops[name]\n  if (!all) throw Error(\'No shop \' + name)\n  return all\n}\nexport function list(name) {\n  return allOf(name).map(row)\n}\nexport function over(name, price) {\n  return allOf(name).filter(x => x[1] > price).map(row)\n}\n' + MAIN + "  const [command, ...rest] = process.argv.slice(2)\n  if (command === 'over') print(over(...rest))\n  else print(list(command))\n}\n"
const own = (text, not) => text.split('\n').filter(l => /\w/.test(l) && !not.includes(l + '\n'))
async function shop(name, first, second, order) {
  const r = setup(name), w = world({ steps: [ONE, TWO], project: r.project }), mate = w.crew['first-mate']; mate.busy = undefined
  fs.writeFileSync(join(r.project, 'shop.js'), SHOP); git(r.project, 'add', '.', ':!.claude'); git(r.project, 'commit', '-qm', 'Shop'); git(r.copy, 'merge', '-q', 'main')
  w.approve(); await w.go(); await until(() => w.told('engineer').length)
  r.commit({ 'shop.js': first }); const one = await r.kept(); w.does('s1', [refTo(one)]); await w.until(() => w.told('engineer').at(-1) === 'To do: Add snooze')
  r.fresh('second'); r.commit({ 'shop.js': second }); const other = await r.kept(); w.does('s2', [refTo(other)])
  await w.until(() => mate.thread.some(t => t.text.includes('reported “Add snooze”')))
  const said = mate.thread.find(t => t.text.includes('reported “Add snooze”')).text; w.accept(order[0])
  return { r, w, one, other, said, project: () => read(r.project, 'shop.js') }
}
test('two commands that share a few lines by chance don’t wait for each other, and that they do is said', async () => {
  for (const order of [['s2', 's1'], ['s1', 's2']]) {
    const x = await shop('by chance ' + order, CHEAP, OVER, order), { r, w, one, other } = x, mine = { s1: own(CHEAP, SHOP), s2: own(OVER, SHOP) }
    assert.deepEqual([r.has(other, one), await under(r.project, other)], [false, []])
    // Told to First mate as it is reported, and kept for the owner's page.
    assert.match(x.said, /A few lines in it are also in “Send the reminder”, which the owner hasn’t accepted\./)
    await w.until(() => w.hand(order[0]).hand?.placed); for (const l of mine[order[0]]) assert.ok(x.project().includes(l), l)
    if (order[0] === 's2') assert.deepEqual([await few(r.project, other), (await shownOf(r.project, other)).few], [[one], [one]]); else assert.deepEqual(await few(r.project, other), [])
    // Both rewrote the same place, so the other is First mate's to settle, and the project has all of the first.
    w.accept(order[1]); await w.until(() => w.hand(order[1]).hand?.state === 'clash' && w.told('first-mate').some(t => t.includes('clashes with the project')))
    for (const l of mine[order[0]]) assert.ok(x.project().includes(l), l)
  }
})
test('half of what a step wrote in a file, or five of its lines together, is a real share and waits', async () => {
  const block = Array.from({ length: 5 }, (_, i) => `  part ${i} of it\n`), big = Array.from({ length: 30 }, (_, i) => `alpha ${i} of thirty\n`), at = (n, text) => START.replace(`line ${n}\n`, `line ${n}\n${text}`)
  for (const [how, first, second, waits] of [
    ['five together', at(2, big.join('') + block.join('')), at(9, 'bravo\n' + block.join('') + 'bravo end\n'), true],
    ['five with an empty line between', at(2, big.join('') + block.join('')), at(9, block.join('\n')), true],
    ['four together', at(2, big.join('') + block.join('')), at(9, 'bravo\n' + block.slice(1).join('')), false],
    ['five apart', at(2, big.join('') + block.join('')), at(9, block.join('bravo\n')), false],
    ['five in another order', at(2, big.join('') + block.join('')), at(9, [...block].reverse().join('')), false],
    ['five with brackets', at(2, big.join('') + 'if (x) {\n  one()\n  two()\n  }\n}\n'), at(9, 'if (x) {\n  one()\n  two()\n  }\n}\n'), true],
    ['five brackets', at(2, big.join('') + '}\n)\n}\n)\n}\none()\n'), at(9, '}\n)\n}\n)\n}\ntwo()\none()\n'), false],
    ['half of a little', at(2, 'alpha one\nalpha two\n'), at(9, 'bravo\nalpha two\n'), true],
    ['less than half', at(2, 'alpha one\nalpha two\nalpha three\n'), at(9, 'bravo\nalpha two\n'), false],
  ]) {
    const r = setup('share ' + how); r.commit({ 'main.txt': first }); const one = await r.kept(); r.fresh('second'); r.commit({ 'main.txt': second }); const two = await r.kept()
    assert.deepEqual([await under(r.project, two), await few(r.project, two), r.has(two, one)], waits ? [[one], [], false] : [[], [one], false], how)
  }
  // Counted is what the step wrote itself, over every time it was done: neither what lies under it nor only its last change.
  const r = setup('share own'); r.commit({ 'main.txt': at(2, big.join('')) }); const low = await r.kept(); r.commit({ 'main.txt': at(2, big.join('') + 'alpha last\nalpha end\n') }); const top = await r.kept()
  r.fresh('second'); r.commit({ 'main.txt': at(9, 'bravo\nalpha last\n') }); const two = await r.kept(); assert.deepEqual([await under(r.project, two), await few(r.project, two), r.has(top, low)], [[top], [], true])
  const q = setup('share again'); q.commit({ 'main.txt': at(2, big.join('')) }); const one = await q.kept(); q.commit({ 'main.txt': at(2, big.join('') + 'alpha last\n') }); const redo = await q.kept([one])
  q.fresh('second'); q.commit({ 'main.txt': at(9, 'bravo\nalpha last\n') }); const three = await q.kept(); assert.deepEqual([await under(q.project, three), await few(q.project, three)], [[], [redo]])
})
test('moved by the owner’s own hand onto a commit kept wrongly, the project is seen to lack the first step’s work', async () => {
  const x = await two('forwarded', wrongly), { w, r } = x; w.crew['first-mate'].busy = undefined
  git(r.project, 'merge', '-q', '--ff-only', x.other); w.accept('s1'); await w.until(() => w.told('first-mate').some(t => t.includes('are missing from the project'))); assert.equal(w.hand('s1').hand.placed, false)
})
test('ten lines over all its files are a real share too, with those taken out, and fewer are only named', async () => {
  const base = Array.from({ length: 60 }, (_, i) => `base ${i} here\n`), many = Array.from({ length: 100 }, (_, i) => `alpha ${i} of many\n`), files = make => Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}.js`, make(i)])), at = (n, ...more) => [...base.slice(0, n), ...more, ...base.slice(n)]
  const ten = (i, n) => `top ${i}\n` + Array.from({ length: n }, (_, j) => `alpha ${i} ${j} it\n`).join(''), apart = list => list.flatMap((l, i) => [l, `bravo ${i}\n`]), one_ = list => ({ 'big.js': list.join('') })
  const cut = (n, more) => one_([...base.slice(0, 5), ...more, ...base.slice(5, 10), ...base.slice(10 + n)])
  for (const [how, was, first, second, waits] of [
    ['a few lines of each of twelve files', files(i => ten(i, 0)), files(i => ten(i, 10)), files(i => ten(i, 4)), true],
    ['ten of a hundred, apart', one_(base), one_(at(5, ...many)), one_(at(30, ...apart(many.slice(0, 10)))), true],
    ['nine of a hundred, apart', one_(base), one_(at(5, ...many)), one_(at(30, ...apart(many.slice(0, 9)))), false],
    ['ten that stand in the project too', one_(base), one_(at(5, ...many)), one_(at(30, ...base.slice(0, 20), 'bravo\n', many[0])), false],
    ['blank lines and brackets', one_(base), one_(at(5, ...many, ...Array(20).fill('\n)\n'))), one_(at(30, 'bravo\n', many[0], ...Array(20).fill('\n)\n'))), false],
    ['forty taken out, and four of ten written', one_(base), cut(40, many.slice(0, 10)), cut(40, many.slice(0, 4)), true],
    ['four taken out, where both also wrote', one_(base), cut(40, many.slice(0, 10)), cut(4, ['bravo\n']), false],
    ['twenty of sixty in one piece, in a new file', one_(base), { 'one.js': many.slice(0, 60).join('') }, { 'two.js': 'bravo\n' + many.slice(5, 25).join('') }, true],
    ['six of sixty in one piece, in a file that was there', { ...one_(base), 'o.js': 'o\n' }, one_(at(5, ...many.slice(0, 60))), { 'o.js': 'o\n' + many.slice(5, 11).join('') }, false],
  ]) {
    const r = setup('ten ' + how); for (const [f, text] of Object.entries(was)) fs.writeFileSync(join(r.project, f), text); git(r.project, 'add', '.', ':!.claude'); git(r.project, 'commit', '-qm', 'Was'); git(r.copy, 'merge', '-q', 'main')
    r.commit(first); const one = await r.kept(); r.fresh('second'); r.commit(second); const two = await r.kept()
    assert.deepEqual([await under(r.project, two), await few(r.project, two)], waits ? [[one], []] : [[], [one]], how)
  }
  // Files that begin as others in the project do have nothing of each other's.
  const r = setup('ten begin alike'), head = many.slice(0, 12).join(''); fs.writeFileSync(join(r.project, 'old.js'), head + 'old\n'); git(r.project, 'add', '.', ':!.claude'); git(r.project, 'commit', '-qm', 'Was'); git(r.copy, 'merge', '-q', 'main')
  const own = t => Array.from({ length: 20 }, (_, i) => `${t} ${i}\n`).join(''); r.commit({ 'one.js': head + own('alpha') }); await r.kept(); r.fresh('second'); r.commit({ 'two.js': head + own('bravo') }); const two = await r.kept()
  assert.deepEqual([await under(r.project, two), await few(r.project, two)], [[], []])
})
test('two steps that each wrote the same lines anew in their own way share nothing: neither waits, is named, or brings the other in', async () => {
  const old = (t, n = 12) => Array.from({ length: n }, (_, i) => `  ${t} step ${i} of it\n`).join(''), at = t => START.replace('line 6\n', t)
  for (const n of [1, 12]) {
    const r = setup('anew each ' + n), w = world({ steps: [ONE, TWO], project: r.project }), mate = w.crew['first-mate']; mate.busy = undefined
    fs.writeFileSync(join(r.project, 'main.txt'), at(old('old', n))); git(r.project, 'commit', '-qam', 'Old'); git(r.copy, 'merge', '-q', 'main'); w.approve(); await w.go(); await until(() => w.told('engineer').length)
    r.commit({ 'main.txt': at(old('alpha', n)) + old('more alpha') }); const one = await r.kept(); w.does('s1', [refTo(one)]); await w.until(() => w.told('engineer').at(-1) === 'To do: Add snooze')
    r.fresh('second'); r.commit({ 'main.txt': at(old('bravo', n)) + old('more bravo') }); const other = await r.kept(); w.does('s2', [refTo(other)])
    assert.deepEqual([await under(r.project, other), await few(r.project, other)], [[], []]); await w.until(() => mate.thread.some(t => t.text.includes('reported “Add snooze”'))); assert.ok(!mate.thread.some(t => t.text.includes('A few lines')))
    w.accept('s2'); await w.until(() => w.hand('s2').hand?.placed); assert.match(read(r.project, 'main.txt'), /bravo/); assert.doesNotMatch(read(r.project, 'main.txt'), /alpha/)
    w.accept('s1'); await w.until(() => w.hand('s1').hand?.state === 'clash')
  }
})
test('the owner’s page names a few common lines with work of another Voyage, also once that was done over, and no longer once it is accepted', async () => {
  const r = setup('elsewhere'), w = world({ steps: [ONE], project: r.project }), mate = w.crew['first-mate']; mate.busy = undefined; w.approve(); await w.go()
  const many = Array.from({ length: 9 }, (_, i) => `alpha ${i} of nine\n`), kept = async (name, text) => { r.fresh(name); r.commit({ 'main.txt': START + text }); return r.kept() }
  const give = (slug, sha) => { w.put(slug, MATE, 'assignment', { step: 's1', holder: { role: 'engineer' } }); return w.report('s1', slug, [refTo(sha)]) }
  w.all.second = []; w.plan([{ ...TWO, id: 's1' }], MATE, 'second'); const one = await kept('first', many.join('')); give('second', one)
  const other = await kept('mine', 'bravo\n' + many[0] + many[1]), entry = give('tides', other).id
  const shown = (list = [one]) => w.h.steps('tides', [{ ...ONE, status: 'done', assignment: { handback: { entry, work: { files: [], few: list } } } }])[0].assignment.handback.work.as
  assert.deepEqual([await few(r.project, other), shown(), shown([])], [[one], [{ title: 'Add snooze', files: [] }], undefined])
  git(r.copy, 'checkout', '-q', 'first'); r.commit({ 'main.txt': START + many.slice(1).join('') }); give('second', await r.kept([one])); assert.deepEqual(shown(), [{ title: 'Add snooze', files: [] }], 'done over')
  assert.deepEqual(shown(['0'.repeat(40), one]), [{ files: [] }, { title: 'Add snooze', files: [] }]); w.mark('s1', 'done', undefined, 'second'); w.accept('s1', 'second'); assert.equal(shown(), undefined)
  // An earlier result of its own step isn't other work.
  give('tides', other); assert.equal(shown([other]), undefined)
})
// Pairs of steps made at random: SEEDS=<how many> and FIRST=<from which> for more of them, or one again.
test('of any two steps, every accepted line is in the project or First mate was told', { timeout: 3_600_000 }, async () => {
  const FIRST = Number(process.env.FIRST ?? 1), SEEDS = Number(process.env.SEEDS ?? 24), came = {}
  const COMMON = ['} else {', 'return null', '  },', "const test = require('node:test')"]
  async function pair(seed) {
    let x = seed * 2654435761 % 4294967296
    const rnd = n => { x = (Math.imul(x ^ x >>> 15, 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return (x >>> 8) % n }, pick = list => list[rnd(list.length)]
    const r = setup('seed ' + seed), files = ['main.txt', 'new.js', 'other.js'], text = () => Object.fromEntries(files.map(f => [f, read(r.copy, f)])), all_ = dir => files.map(f => read(dir, f) ?? '').join('')
    const step = name => {
      for (let i = 0; i <= rnd(3); i++) {
        const f = pick(files), was = (read(r.copy, f) ?? '').split('\n').slice(0, -1), at = f === 'main.txt' ? pick([2, 3, 6, 10]) : rnd(was.length + 1)
        const block = Array.from({ length: 1 + rnd(4) }, (_, k) => rnd(3) ? `${name} ${i}.${k}` : pick(COMMON)); block.push(`${name} ${i}.end`)
        was.splice(Math.min(at, was.length), rnd(3) ? 0 : 1 + rnd(3), ...block); r.write({ [f]: was.join('\n') + '\n' })
      }
    }
    const own = (now, was, name) => [...new Set(now.split('\n'))].filter(l => l.startsWith(name) && !was.includes(l + '\n'))
    const w = world({ steps: [ONE, TWO], project: r.project }), mate = w.crew['first-mate'], told = () => w.told('first-mate').filter(t => /clashes with|are missing from|is back in/.test(t)); mate.busy = undefined
    w.approve(); await w.go(); await until(() => w.told('engineer').length)
    const committed = rnd(2), way = pick(['fresh', 'on', 'on', 'squashed', 'reset']); step('alpha'); if (committed) r.commit({}); const a = all_(r.copy), one = await r.kept()
    if (way === 'fresh' || way === 'reset') { git(r.copy, 'add', '-A'); git(r.copy, 'stash', '-q'); if (way === 'fresh') git(r.copy, 'checkout', '-q', '-b', 'second', 'main'); else git(r.copy, 'reset', '-q', '--hard', 'main') }
    const before = way === 'fresh' || way === 'reset' ? '' : a
    step('bravo'); if (rnd(3) === 0 && way === 'on' && read(r.copy, 'new.js')) r.write({ 'new.js': null })
    if (way === 'squashed') { git(r.copy, 'reset', '-q', '--soft', 'main'); git(r.copy, 'add', '-A'); git(r.copy, 'commit', '-qm', 'All') } else if (rnd(2)) { git(r.copy, 'add', '-A'); git(r.copy, 'commit', '-qm', 'B', '--allow-empty') }
    const b = all_(r.copy), two = await r.kept(), order = pick([['s1', 's2'], ['s2', 's1']])
    w.report('s1', 'tides', [refTo(one)]); w.mark('s1', 'done'); w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'engineer' } }); w.report('s2', 'tides', [refTo(two)]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'
    const still = ids => ids.every(id => ['clash', 'apart', 'under'].includes(w.hand(id).hand?.state) || w.hand(id).hand?.placed)
    w.accept(order[0]); await w.until(() => still(order.slice(0, 1))); await w.rest(150)
    // Nothing of the first goes in with the second alone unless the second says so.
    if (order[0] === 's2' && w.hand('s2').hand?.placed && own(a, '', 'alpha').some(l => all_(r.project).includes(l + '\n'))) { assert.deepEqual(await few(r.project, two), [one], `seed ${seed}: unnamed`); came.named = (came.named ?? 0) + 1 }
    w.accept(order[1]); await w.until(() => still(order) && !order.some(id => w.hand(id).hand.state === 'under')); await w.rest(500)
    const project = all_(r.project), says = `seed ${seed}: ${committed ? 'committed' : 'uncommitted'}, ${way}, ${order}, told ${told()}`
    const mine = own(a, '', 'alpha'), theirs = own(b, a, 'bravo'), took = before ? mine.filter(l => !b.includes(l + '\n')) : []
    // What the second step took out of commits its own branch still has is its doing, and is shown with it.
    const shown = took.filter(() => committed && way === 'on'), lacks = [...mine, ...theirs].filter(l => !shown.includes(l) && !took.includes(l) && !project.includes(l + '\n'))
    if (!told().length) assert.deepEqual([lacks, took.filter(l => !shown.includes(l)), shown.filter(l => project.includes(l + '\n'))], [[], [], []], says)
    came[told().length ? 'told' : 'both in'] = (came[told().length ? 'told' : 'both in'] ?? 0) + 1
    fs.rmSync(r.project, { recursive: true, force: true })
  }
  const seeds = Array.from({ length: SEEDS }, (_, i) => FIRST + i), wrong = []
  await Promise.all(Array.from({ length: 4 }, async () => { for (let s; (s = seeds.shift()) !== undefined;) await pair(s).catch(error => wrong.push(`seed ${s}: ${error.message}`)) }))
  if (process.env.SEEDS) console.log(came); assert.deepEqual(wrong, []); assert.ok(SEEDS < 24 || came.told && came['both in'], JSON.stringify(came))
})
