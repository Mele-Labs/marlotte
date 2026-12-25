'use strict'
// node --test desktop/tests/set-aside.cjs. Work that was set aside before a merge, with git stash or by --autostash, and that Git
// left out as it was put back or that never came back, is said of the result it isn't in. With real Git, up to the owner.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path')
const { keep, refTo, without } = require('../work.cjs')
const { world, repo, until, git, ONE } = require('./fixtures/handing-over.cjs')
const { GONE, NEW, OLD, add, put } = require('./fixtures/left-out.cjs')

const NOTHING = { his: [], own: [] }, tries = (dir, ...args) => { try { git(dir, ...args); return true } catch { return false } }
// A project with `was` in it, and the crew's copy of it.
function begun(name, was) {
  const r = repo('aside ' + name), g = (...a) => git(r.copy, ...a)
  put(r.project, was); add(r.project); git(r.project, 'commit', '-qm', 'Was'); g('merge', '-q', 'main')
  return { ...r, g, his: files => { put(r.project, files); add(r.project); git(r.project, 'commit', '-qm', 'His', '--allow-empty') } }
}
const WAYS = {
  // Whether each was put back without a word.
  staged: g => { g('add', '-A'); g('stash', '-q'); g('merge', '-q', '--no-edit', 'main'); return copy => tries(copy, 'stash', 'pop', '-q') },
  'not staged': g => { g('stash', '-q'); return copy => tries(copy, 'merge', '-q', '--no-edit', 'main') && tries(copy, 'stash', 'pop', '-q') },
  autostash: g => { g('add', '-A'); return copy => tries(copy, 'merge', '-q', '--no-edit', '--autostash', 'main') && !git(copy, 'stash', 'list') },
}
const found = async (project, copy) => { const { aside, ...rest } = await without(project, await keep(copy, project)); return { ...rest, ...(aside ? { aside: aside.map(x => x.path) } : {}) } }

test('whatever Git left out as work was put back after a merge is said, the crew’s and the project’s, and nothing else is', async () => {
  const quiet = {}
  for (const [way, go] of Object.entries(WAYS)) for (const [how, [was, edits, moves, files]] of Object.entries(GONE)) for (const crewEdits of [true, false]) {
    const { project, copy, g, his } = begun(`${way} ${how} ${crewEdits}`, was)
    his(crewEdits ? moves : edits); put(copy, crewEdits ? edits : moves)
    if (!go(g)(copy)) continue
    const there = fs.readdirSync(copy, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && !f.parentPath.includes('/.git')).map(f => fs.readFileSync(join(f.parentPath, f.name), 'utf8')), lost = files.filter(f => !there.includes(edits[f]))
    if (lost.length) quiet[way] = (quiet[way] ?? 0) + 1
    assert.deepEqual(await found(project, copy), !lost.length ? NOTHING : crewEdits ? { ...NOTHING, aside: lost } : { his: lost, own: [] }, `${way}, ${how}, ${crewEdits ? 'the crew edited' : 'the crew moved'}`)
  }
  // Of twelve each. With new files left in the folder, Git always says so itself.
  assert.deepEqual(quiet, { staged: 7, autostash: 7 })
})

// The crew writes the file anew and puts what was in it beside it, just as the owner moved it: the one of the crew's that Git drops.
const [WAS, EDITS, MOVES] = GONE['the target there as the other side has it, moved and edited']
const dropped = (name, back = g => g('stash', 'pop', '-q')) => { const r = begun(name, WAS); r.his(MOVES); put(r.copy, { ...EDITS, 'extra.js': 'extra\n' }); r.g('add', '-A'); r.g('stash', '-q'); r.g('merge', '-q', '--no-edit', 'main'); back(r.g, r.copy); return r }
test('what was set aside and never came back is said, and what is in the result, or was, isn’t', async () => {
  const r = dropped('thrown away', (g, copy) => { g('stash', 'drop', '-q'); put(copy, { 'b.js': 'b\n' }) })
  assert.ok((await found(r.project, r.copy)).aside.includes('one.js'))
  // Put back by hand, or in the copy for a time and then taken out by the crew.
  const back = dropped('put back', (g, copy) => { g('stash', 'pop', '-q'); put(copy, { 'moved.js': NEW }) }); assert.deepEqual(await found(back.project, back.copy), NOTHING)
  const out = dropped('taken out', (g, copy) => { g('stash', 'pop', '-q'); put(copy, { 'one.js': NEW }); g('add', '-A'); g('commit', '-qm', 'Back'); put(copy, { 'one.js': null }); g('commit', '-qam', 'Out') }); assert.deepEqual(await found(out.project, out.copy), NOTHING)
  // With nothing merged since, or set aside in another copy, it is no word of this one.
  const none = begun('no merge', WAS); put(none.copy, EDITS); none.g('add', '-A'); none.g('stash', '-q'); put(none.copy, { 'b.js': 'b\n' }); assert.deepEqual(await found(none.project, none.copy), NOTHING)
  const other = begun('another copy', WAS), two = join(other.project, '.claude/worktrees/lookout-1'); git(other.project, 'worktree', 'add', '-q', '-b', 'lookout-1', two, 'main'); other.his(MOVES)
  put(two, EDITS); git(two, 'add', '-A'); git(two, 'stash', '-q'); git(two, 'merge', '-q', 'main'); git(two, 'stash', 'pop', '-q')
  put(other.copy, { 'b.js': 'b\n' }); other.g('add', '-A'); other.g('commit', '-qm', 'B'); other.g('merge', '-q', '--no-edit', 'main')
  assert.deepEqual([await found(other.project, other.copy), (await found(other.project, two)).aside], [NOTHING, ['one.js']])
})
// Put back in full, and then named anew and written on before the result is made: Git no longer sees that it is the same file.
const LONG = Array.from({ length: 12 }, (_, i) => `line ${i + 1} of it\n`).join('')
test('what was put back and then renamed is never said to be missing, and what can’t be told is only said by its name', async () => {
  const went = async (how, was, set, theirs, then) => {
    const r = begun('renamed ' + how, { 'b.js': 'b\n', ...was }); r.his(theirs); put(r.copy, set); r.g('add', '-A')
    if (how.includes('autostash')) r.g('merge', '-q', '--no-edit', '--autostash', 'main'); else { r.g('stash', '-q'); r.g('merge', '-q', '--no-edit', 'main'); r.g('stash', 'pop', '-q') }
    put(r.copy, then); const { aside } = await without(r.project, await keep(r.copy, r.project)); return aside?.map(x => [x.path, x.gone])
  }
  const HELP = 'const at = when => when\nmodule.exports = { at }\n', other = { 'b.js': 'b2\n' }
  assert.equal(await went('new', {}, { 'helper.js': HELP }, other, { 'helper.js': null, 'reminder.js': HELP + 'at()\n' }), undefined)
  const edited = LONG.replace('line 3 of it', 'line 3 as the crew has it'), both = edited.replace('line 11 of it', 'line 11 as the owner has it')
  assert.equal(await went('edited autostash', { 'helper.js': LONG }, { 'helper.js': edited }, other, { 'helper.js': null, 'reminder.js': edited + 'more\n' }), undefined)
  assert.equal(await went('edited by both', { 'helper.js': LONG }, { 'helper.js': edited }, { 'helper.js': LONG.replace('line 11 of it', 'line 11 as the owner has it') }, { 'helper.js': null, 'reminder.js': both + 'more\n' }), undefined)
  // In two files, no one of them has it. Some of it is in none. A line that was only taken out is nowhere to be found.
  assert.deepEqual(await went('in two', {}, { 'helper.js': HELP }, other, { 'helper.js': null, 'one.js': HELP.split('\n')[0] + '\n', 'two.js': HELP.split('\n')[1] + '\n' }), [['helper.js', false]])
  assert.deepEqual(await went('in part', {}, { 'helper.js': HELP }, other, { 'helper.js': null, 'one.js': HELP.split('\n')[0] + '\n' }), [['helper.js', true]])
  assert.deepEqual(await went('taken out', { 'helper.js': LONG }, { 'helper.js': LONG.replace('line 3 of it\n', '') }, other, { 'helper.js': null, 'reminder.js': LONG + 'more\n' }), [['helper.js', false]])
  // A line that any file may have doesn't make another file the same one.
  assert.deepEqual(await went('a common line', { 'helper.js': LONG }, { 'helper.js': LONG + '}\n' }, other, { 'helper.js': null, 'far.js': 'if (x) {\n}\n' }), [['helper.js', false]])
})
test('a rebase that sets work aside by itself counts too, and what one result said isn’t said of the next', async () => {
  const r = begun('rebased', WAS); r.his(MOVES); put(r.copy, { 'extra.js': 'extra\n' }); r.g('add', '-A'); r.g('commit', '-qm', 'Extra'); put(r.copy, EDITS); r.g('add', '-A')
  r.g('rebase', '-q', '--autostash', 'main'); assert.equal(fs.existsSync(join(r.copy, 'one.js')), false)
  const one = await keep(r.copy, r.project), { aside } = await without(r.project, one); assert.deepEqual(aside.map(x => x.path), ['one.js'])
  // What was set aside can be read where it says.
  assert.equal(git(r.project, 'show', `${aside[0].at}:one.js`) + '\n', NEW)
  // The same step done again takes the place of the first, so it is said again.
  assert.deepEqual((await without(r.project, await keep(r.copy, r.project, [one]))).aside?.length, 1)
  // Git's times are whole seconds.
  await new Promise(go => setTimeout(go, 1100)); assert.deepEqual((await found(r.project, r.copy)).aside, undefined)
})
test('a copy whose record of merges doesn’t reach back says that they couldn’t be checked, once', async () => {
  const r = dropped('cut'), log = git(r.copy, 'rev-parse', '--path-format=absolute', '--git-path', 'logs/HEAD'), all = fs.readFileSync(log, 'utf8').split('\n')
  fs.writeFileSync(log, all.slice(2).join('\n')); assert.equal((await without(r.project, await keep(r.copy, r.project))).unsure, true)
  await new Promise(go => setTimeout(go, 1100)); put(r.copy, { 'c.js': 'c\n' }); assert.equal((await without(r.project, await keep(r.copy, r.project))).unsure, undefined)
  const bare = dropped('no record'); fs.rmSync(git(bare.copy, 'rev-parse', '--path-format=absolute', '--git-path', 'logs/HEAD')); assert.equal((await without(bare.project, await keep(bare.copy, bare.project))).unsure, true)
})
test('First mate hears where to read what was set aside, the owner reads it as a fact, and accepting puts the result in all the same', async () => {
  // It was thrown away, or its lines stand in another file between the marks of a clash, or Git's record of the copy was cut.
  const ways = { gone: EDITS, away: EDITS, cut: {} }
  const heard = { gone: /set aside before a merge and aren’t in the result:\n- one\.js, to read with git show [0-9a-f]{12}:<file>/, away: /aren’t in the result under those names\. Their lines may be in another file:\n- one\.js, to read with git show [0-9a-f]{12}:<file>/, cut: /couldn’t be checked/ }
  for (const [way, edits] of Object.entries(ways)) {
    const cut = way === 'cut', { project, copy, g, his } = begun('told ' + way, WAS), w = world({ steps: [ONE], project }), mate = w.crew['first-mate']; mate.busy = undefined
    w.approve(); await w.go(); await until(() => w.told('engineer').length); his(MOVES)
    put(copy, { ...edits, 'extra.js': 'extra\n' }); g('add', '-A'); g('stash', '-q'); g('merge', '-q', '--no-edit', 'main'); if (way === 'gone') { g('stash', 'drop', '-q'); put(copy, { 'extra.js': 'extra\n' }) } else tries(copy, 'stash', 'pop', '-q')
    if (cut) { const log = git(copy, 'rev-parse', '--path-format=absolute', '--git-path', 'logs/HEAD'); fs.writeFileSync(log, fs.readFileSync(log, 'utf8').split('\n').slice(1).join('\n')) }
    w.does('s1', [refTo(await keep(copy, project))])
    await w.until(() => mate.thread.some(t => heard[way].test(t.text)))
    assert.doesNotMatch(mate.thread.at(-1).text, /was to be built on these|own change is missing|lost/)
    assert.deepEqual(w.hand('s1').lacks, { gone: { aside: true, told: true }, away: { away: ['one.js'], told: true }, cut: { unsure: true, told: true } }[way])
    w.accept('s1'); await w.until(() => w.hand('s1').hand?.placed); assert.equal(fs.existsSync(join(project, 'extra.js')), true)
  }
})
