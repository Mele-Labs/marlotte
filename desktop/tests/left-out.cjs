'use strict'
// node --test desktop/tests/left-out.cjs. What Git leaves out of a merge without a clash is one, and accepted work that was
// lost that way is found. With real Git, up to the project.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { keep, leftOut, mergeTree, refTo, without } = require('../work.cjs')
const { merge } = require('../merge.cjs')
const { world, repo, until, git, MATE, ONE, TWO } = require('./fixtures/handing-over.cjs')

const OLD = 'a1\na2\na3\na4\na5\na6\na7\na8\n', NEW = 'b1\nb2\n', EDIT = OLD.replace('a2\n', 'a2\nput in\n'), TRIM = 'a1\n'
const put = (dir, files) => { for (const [f, text] of Object.entries(files)) { const at = join(dir, f); if (text === null) fs.rmSync(at); else { fs.mkdirSync(join(at, '..'), { recursive: true }); fs.writeFileSync(at, text) } } }
// All but the crew's own copy, which is in the project's folder.
const add = dir => git(dir, 'add', '-A', '--', '.', ':!.claude')
// Two branches of one project, each from `was` with its own files.
function sides(name, was, left, right) {
  const { project: dir } = repo('left out ' + name), on = (branch, files) => { git(dir, 'checkout', '-q', '-B', branch, 'was'); put(dir, files); add(dir); git(dir, 'commit', '-qm', branch, '--allow-empty') }
  put(dir, was); add(dir); git(dir, 'commit', '-qm', 'Was'); git(dir, 'branch', '-f', 'was'); on('left', left); on('right', right)
  return dir
}
const GONE = {
  'the target there with the old content': [{ 'one.js': OLD }, { 'one.js': NEW, 'moved.js': OLD }, { 'one.js': null, 'moved.js': OLD }, ['one.js']],
  'the target there as the other side has it, moved and edited': [{ 'one.js': OLD }, { 'one.js': NEW, 'moved.js': EDIT }, { 'one.js': null, 'moved.js': EDIT }, ['one.js']],
  'only lines taken out': [{ 'one.js': OLD }, { 'one.js': TRIM, 'moved.js': OLD }, { 'one.js': null, 'moved.js': OLD }, ['one.js']],
  'a whole folder moved': [{ 'src/one.js': OLD, 'src/two.js': OLD.replaceAll('a', 'c') }, { 'src/one.js': NEW, 'lib/one.js': OLD }, { 'src/one.js': null, 'src/two.js': null, 'lib/one.js': OLD, 'lib/two.js': OLD.replaceAll('a', 'c') }, ['src/one.js']],
  'split on one side': [{ 'one.js': OLD }, { 'one.js': 'a1\na2\na3\n', 'moved.js': OLD, 'rest.js': 'a4\na5\na6\na7\na8\n' }, { 'one.js': null, 'moved.js': OLD }, ['one.js']],
  'copied to more than one place': [{ 'one.js': OLD }, { 'one.js': NEW, 'moved.js': OLD, 'more.js': OLD }, { 'one.js': null, 'moved.js': OLD, 'other.js': EDIT }, ['one.js']],
}
const CLEAN = {
  'only moved on both sides': [{ 'one.js': OLD }, { 'one.js': null, 'moved.js': OLD }, { 'one.js': null, 'moved.js': OLD }, { 'one.js': undefined, 'moved.js': OLD }],
  'moved on one side, edited on the other': [{ 'one.js': OLD }, { 'one.js': EDIT }, { 'one.js': null, 'moved.js': OLD }, { 'one.js': undefined, 'moved.js': EDIT }],
  'moved and edited on one side, edited elsewhere on the other': [{ 'one.js': OLD }, { 'one.js': EDIT }, { 'one.js': null, 'moved.js': OLD.replace('a7\n', 'a7\nmore\n') }, { 'moved.js': EDIT.replace('a7\n', 'a7\nmore\n') }],
  'the same edit on both sides, moved on one': [{ 'one.js': OLD }, { 'one.js': EDIT }, { 'one.js': null, 'moved.js': EDIT }, { 'moved.js': EDIT }],
  'a line taken out, moved on the other side': [{ 'one.js': OLD }, { 'one.js': OLD.replace('a3\n', '') }, { 'one.js': null, 'moved.js': OLD }, { 'moved.js': OLD.replace('a3\n', '') }],
  'a whole folder moved, one file in it edited': [{ 'src/one.js': OLD, 'src/two.js': OLD.replaceAll('a', 'c') }, { 'src/one.js': EDIT }, { 'src/one.js': null, 'src/two.js': null, 'lib/one.js': OLD, 'lib/two.js': OLD.replaceAll('a', 'c') }, { 'lib/one.js': EDIT, 'src/one.js': undefined }],
  'copied and moved, the edit carried to one of them': [{ 'one.js': OLD }, { 'one.js': EDIT }, { 'one.js': null, 'moved.js': OLD, 'more.js': OLD }, undefined],
  'copied on one side, edited on the other': [{ 'one.js': OLD }, { 'one.js': EDIT }, { 'copy.js': OLD }, { 'one.js': EDIT, 'copy.js': OLD }],
  'gone on both sides': [{ 'one.js': OLD, 'two.js': NEW }, { 'one.js': null }, { 'one.js': null }, { 'one.js': undefined }],
}
const into = (dir, from, sha) => { git(dir, 'checkout', '-q', '-B', 'main', from); return merge(dir, git(dir, 'rev-parse', sha), { branch: 'main', words: 'In' }).then(() => undefined, e => e) }
test('a merge that leaves out what one side changed is a clash, whichever side is the project, and the project stays as it was', async () => {
  const none = []
  for (const [how, [was, left, right, files]] of Object.entries(GONE)) {
    let quiet = 0
    for (const [a, b] of [['left', 'right'], ['right', 'left']]) {
      const dir = sides(`${how} ${a}`, was, left, right), said = await mergeTree(dir, a, b), start = git(dir, 'rev-parse', a), error = await into(dir, a, b)
      // Which side comes first makes a difference to Git: it may have put it where the other side moved it.
      if (!said.clash.length) { for (const f of files) assert.ok(git(dir, 'ls-tree', '-r', said.tree).includes(git(dir, 'rev-parse', `left:${f}`)), `${how}, ${a}: ${f}`); assert.equal(error, undefined); continue }
      assert.deepEqual([error?.why, git(dir, 'rev-parse', 'main'), git(dir, 'status', '--porcelain', '--untracked-files=no')], ['clash', start, ''], `${how}, ${a}`)
      if (said.quiet) { quiet++; assert.deepEqual([said.clash, error.on, error.quiet], [files, files, true], `${how}, ${a}`) }
    }
    if (!quiet) none.push(how)
  }
  assert.deepEqual(none, [], 'each is one that Git leaves out without a word')
})
test('what was moved on one side and edited on the other goes in as Git put it together', async () => {
  for (const [how, [was, left, right, files]] of Object.entries(CLEAN)) for (const [a, b] of [['left', 'right'], ['right', 'left']]) {
    const dir = sides(`${how} ${a}`, was, left, right), { tree, clash } = await mergeTree(dir, a, b)
    assert.deepEqual(clash, [], `${how}, ${a}`)
    for (const [f, text] of Object.entries(files ?? {})) assert.equal(git(dir, 'ls-tree', '--name-only', tree, '--', f) ? git(dir, 'cat-file', 'blob', `${tree}:${f}`) + '\n' : undefined, text, `${how}, ${a}: ${f}`)
    assert.equal(await into(dir, a, b), undefined, how); assert.equal(git(dir, 'rev-parse', 'main^{tree}'), tree, how)
  }
})
test('what a merge outside Marlotte left out is seen, until someone puts it back or if they had a hand in it', async () => {
  const [was, left, right] = GONE['the target there with the old content'], merged = name => { const dir = sides(name, was, left, right); git(dir, 'checkout', '-q', '-B', 'main', 'left'); git(dir, 'merge', '-q', '--no-ff', '--no-commit', 'right'); return dir }
  const sha = dir => git(dir, 'rev-parse', 'left'), seen = dir => leftOut(dir, sha(dir), 'main', ['one.js', 'moved.js'])
  const dir = merged('outside'); git(dir, 'commit', '-qm', 'In'); assert.deepEqual(await seen(dir), ['one.js'])
  // Not the work of the side that moved it.
  assert.deepEqual(await leftOut(dir, git(dir, 'rev-parse', 'right'), 'main', ['one.js', 'moved.js']), [])
  put(dir, { 'more.js': 'more\n' }); add(dir); git(dir, 'commit', '-qm', 'More'); assert.deepEqual(await seen(dir), ['one.js'])
  put(dir, { 'moved.js': NEW }); git(dir, 'commit', '-qam', 'Back'); assert.deepEqual(await seen(dir), [])
  put(dir, { 'moved.js': 'later\n' }); git(dir, 'commit', '-qam', 'Later'); assert.deepEqual(await seen(dir), [])
  const own = merged('by hand'); put(own, { 'moved.js': NEW }); add(own); git(own, 'commit', '-qm', 'In'); assert.deepEqual(await seen(own), [])
})
test('accepted work that Git would leave out without a word stays out, and First mate is told, also when a merge did it before', async () => {
  for (const before of [false, true]) {
    const r = repo('quiet ' + before), w = world({ steps: [ONE, TWO], project: r.project }), mate = w.crew['first-mate']; mate.busy = undefined
    put(r.project, { 'one.js': OLD }); add(r.project); git(r.project, 'commit', '-qm', 'One'); git(r.copy, 'merge', '-q', 'main')
    w.approve(); await w.go(); await until(() => w.told('engineer').length)
    // The crew moves a file that the owner wrote anew, or the other way round, and then the owner merged that by hand.
    const anew = { 'one.js': NEW, 'moved.js': OLD }, moved = { 'one.js': null, 'moved.js': OLD }
    put(r.copy, { ...before ? anew : moved, 'extra.js': 'extra\n' }); git(r.copy, 'add', '-A'); git(r.copy, 'commit', '-qm', 'Crew'); const one = await keep(r.copy, r.project); w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(one)]); w.mark('s1', 'done')
    if (before) git(r.project, 'checkout', '-q', '-b', 'his')
    put(r.project, before ? moved : anew); add(r.project); git(r.project, 'commit', '-qm', 'His')
    if (before) { git(r.project, 'checkout', '-q', 'main'); git(r.project, 'merge', '-q', '--no-ff', '-m', 'In', one); git(r.project, 'merge', '-q', '--no-ff', '-m', 'His', 'his') }
    const main = git(r.project, 'rev-parse', 'main'); w.accept('s1')
    await w.until(() => w.told('first-mate').some(t => t.includes(before ? 'are missing from the project' : 'clashes with the project')))
    assert.deepEqual([w.hand('s1').hand.state, w.hand('s1').hand.placed, git(r.project, 'rev-parse', 'main')], ['clash', false, main])
    const text = mate.thread.at(-1).text; assert.match(text, /one\.js/); assert.equal(/Git can leave it out and still call the merge clean/.test(text), !before)
  }
})
test('what the owner did, left out as the crew took the project into its copy, is told before he accepts, and stays in the project', async () => {
  const HIS = { 'one.js': NEW, 'moved.js': OLD }, MOVED = { 'one.js': null, 'moved.js': OLD }, crew = g => { const was = g('rev-parse', 'HEAD'); g('checkout', '-q', '-b', 'fresh', 'main'); return was }
  const WAYS = {
    merged: g => g('merge', '-q', '--no-edit', crew(g)), rebased: g => g('rebase', '-q', 'main'), picked: g => g('cherry-pick', crew(g)),
    'merged, then squashed': g => { g('merge', '-q', '--no-edit', crew(g)); g('reset', '-q', '--soft', 'main'); g('commit', '-qm', 'All') },
    'merged, and then more': (g, dir) => { g('merge', '-q', '--no-edit', crew(g)); put(dir, { 'more.js': 'more\n' }) },
    // These say nothing: it is there, put back, taken out on purpose, or never touched.
    'main merged in': [g => g('merge', '-q', '--no-edit', 'main'), HIS], 'only edited': [g => g('merge', '-q', '--no-edit', crew(g)), { 'one.js': EDIT }], 'edited, and rebased': [g => g('rebase', '-q', 'main'), { 'one.js': EDIT }],
    'put back': [(g, dir) => { g('merge', '-q', '--no-edit', crew(g)); put(dir, { 'moved.js': NEW }) }, HIS], 'another file': [g => g('rebase', '-q', 'main'), { 'two.js': NEW }],
    'on purpose': [(g, dir) => { crew(g); put(dir, { 'one.js': null }) }, HIS],
  }
  for (const [how, way] of Object.entries(WAYS)) for (const early of [false, true]) {
    const [go, his, told] = Array.isArray(way) ? [...way, false] : [way, HIS, true], { project, copy } = repo(`his ${how} ${early}`), g = (...a) => git(copy, ...a), w = world({ steps: [ONE], project }), mate = w.crew['first-mate']; mate.busy = undefined
    put(project, { 'one.js': OLD }); add(project); git(project, 'commit', '-qm', 'One'); g('merge', '-q', 'main'); w.approve(); await w.go(); await until(() => w.told('engineer').length)
    put(copy, { ...MOVED, 'extra.js': 'extra\n' }); g('add', '-A'); g('commit', '-qm', 'Crew'); if (early) await keep(copy, project)
    put(project, his); add(project); git(project, 'commit', '-qm', 'His'); const main = git(project, 'rev-parse', 'main'); go(g, copy)
    const sha = await keep(copy, project); assert.deepEqual(await without(project, sha), { his: told ? ['one.js'] : [], own: [] }, `${how}, ${early}`)
    if (!told) continue
    w.does('s1', [refTo(sha)]); await w.until(() => mate.thread.some(t => /What the owner did in one\.js, which Git left out/.test(t.text))); assert.deepEqual(w.hand('s1').lacks, { of: [], told: true })
    w.accept('s1'); await w.until(() => w.told('first-mate').some(t => t.includes('clashes with the project')))
    assert.deepEqual([w.hand('s1').hand.state, w.hand('s1').hand.placed, git(project, 'rev-parse', 'main')], ['clash', false, main])
    assert.match(mate.thread.at(-1).text, /one\.js[\s\S]*git show [0-9a-f]+:<file>/)
    // Settled in First mate's own copy, as it was told, it goes in with both.
    if (early || how !== 'merged' && how !== 'rebased') continue
    const own = join(project, '.claude/worktrees/first-mate'); git(project, 'worktree', 'add', '-q', '-b', 'first-mate', own, 'main'); git(own, 'merge', '-q', '--no-edit', sha)
    put(own, { 'moved.js': NEW }); git(own, 'commit', '-qam', 'Back'); const given = w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'first-mate' } }); w.put('tides', MATE, 'handback', { assignment: given.id, outcome: 'Back.' }, { refs: [refTo(await keep(own, project))] }); w.accept('s1')
    await w.until(() => w.hand('s1').hand?.placed); assert.deepEqual([fs.readFileSync(join(project, 'moved.js'), 'utf8'), fs.existsSync(join(project, 'extra.js'))], [NEW, true])
  }
})
test('what the crew did, left out as it took in a project where the owner moved the file, is told before he accepts, and isn’t put in', async () => {
  for (const [how, go] of Object.entries({ merged: g => g('merge', '-q', '--no-edit', 'main'), rebased: g => g('rebase', '-q', 'main'), 'put back': (g, copy) => { g('merge', '-q', '--no-edit', 'main'); put(copy, { 'moved.js': NEW }) }, 'only edited': g => g('merge', '-q', '--no-edit', 'main') })) {
    const { project, copy } = repo('own ' + how), g = (...a) => git(copy, ...a), w = world({ steps: [ONE], project }), mate = w.crew['first-mate']; mate.busy = undefined
    put(project, { 'one.js': OLD }); add(project); git(project, 'commit', '-qm', 'One'); g('merge', '-q', 'main'); w.approve(); await w.go(); await until(() => w.told('engineer').length)
    put(copy, { ...how === 'only edited' ? { 'one.js': EDIT } : { 'one.js': NEW, 'moved.js': OLD }, 'extra.js': 'extra\n' }); g('add', '-A'); g('commit', '-qm', 'Crew')
    git(project, 'mv', 'one.js', 'moved.js'); git(project, 'commit', '-qm', 'His'); go(g, copy)
    // Put on top of the project, a rebase carries it to where the owner moved the file.
    const sha = await keep(copy, project), there = fs.readFileSync(join(copy, 'moved.js'), 'utf8') !== OLD; assert.equal(there, how !== 'merged')
    assert.deepEqual(await without(project, sha), { his: [], own: there ? [] : ['one.js'] }, how); if (there) continue
    const main = git(project, 'rev-parse', 'main'); w.does('s1', [refTo(sha)]); await w.until(() => mate.thread.some(t => /own change is missing from these files[^\n]*\n- What the crew did in one\.js/.test(t.text))); assert.deepEqual(w.hand('s1').lacks, { lost: true, told: true })
    w.accept('s1'); await w.until(() => w.told('first-mate').some(t => t.includes('clashes with the project'))); assert.match(mate.thread.at(-1).text, /one\.js[\s\S]*what the crew did, which is in its commits from before that/)
    assert.deepEqual([w.hand('s1').hand.state, git(project, 'rev-parse', 'main')], ['clash', main])
  }
})
test('what one step’s result was left without is not said of the next step, unless that still has the same merge', async () => {
  const { project, copy } = repo('own later'), g = (...a) => git(copy, ...a), own = async sha => (await without(project, sha)).own
  put(project, { 'one.js': OLD }); add(project); git(project, 'commit', '-qm', 'One'); g('merge', '-q', 'main')
  put(copy, { 'one.js': NEW, 'moved.js': OLD, 'extra.js': 'extra\n' }); g('add', '-A'); g('commit', '-qm', 'Crew')
  git(project, 'mv', 'one.js', 'moved.js'); git(project, 'commit', '-qm', 'His'); g('merge', '-q', '--no-edit', 'main')
  const one = await keep(copy, project); assert.deepEqual(await own(one), ['one.js'])
  // Done again, or gone on with, on top of that merge: still said.
  put(copy, { 'more.js': 'more\n' }); g('add', '-A'); g('commit', '-qm', 'More')
  assert.deepEqual([await own(await keep(copy, project, [one])), await own(await keep(copy, project))], [['one.js'], ['one.js']])
  // The next step, begun from the project in the same copy.
  g('checkout', '-q', '-b', 'second', 'main'); put(copy, { 'b.txt': 'b\n' }); g('add', '-A'); g('commit', '-qm', 'Next')
  assert.deepEqual(await without(project, await keep(copy, project)), { his: [], own: [] })
  // One that loses the same file again, in a merge of its own that it then squashes. Git's times are whole seconds.
  await new Promise(go => setTimeout(go, 1100)); g('checkout', '-q', '-b', 'third', 'main~1')
  put(copy, { 'one.js': NEW, 'moved.js': OLD, 'c.txt': 'c\n' }); g('add', '-A'); g('commit', '-qm', 'Third'); g('merge', '-q', '--no-edit', 'main'); g('reset', '-q', '--soft', 'main'); g('commit', '-qm', 'All')
  assert.deepEqual(await own(await keep(copy, project)), ['one.js'])
})
