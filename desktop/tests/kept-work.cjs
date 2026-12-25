'use strict'
// node --test desktop/tests/kept-work.cjs. What is kept of a copy says only what the copy has, whatever the crew did to
// its branch, and what it has of other work is still told. With real Git, up to the project.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { keep, reader, refTo, truly, under } = require('../work.cjs')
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
  return { ...r, write, commit, kept: () => keep(copy, project), fresh: name => git(copy, 'checkout', '-q', '-f', '-b', name, 'main'),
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
  await w.until(() => w.told('first-mate').some(t => t.includes('isn’t whole in the project')))
  assert.deepEqual([w.hand('s1').hand.state, w.hand('s1').hand.placed, x.there()], ['clash', false, [false, false, true]])
  const told = mate.thread.at(-1).text, command = /“(git diff .*?--3way)”/.exec(told)[1]; assert.ok(told.includes('a1.txt') && told.includes(one), told)
  w.start(); await w.go(); await w.rest(); assert.equal(w.told('first-mate').filter(t => t.includes('isn’t whole')).length, 1)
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
