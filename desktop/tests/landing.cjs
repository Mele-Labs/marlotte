'use strict'
// node --test desktop/tests/landing.cjs. What the owner accepted put into the project once, and followed until it
// is in or they leave it out. The project and the crew’s copies are real ones in Git.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const { open } = require('../handover.cjs')
const { keep, reader, refTo } = require('../work.cjs')
const { log } = require('../merge.cjs')
const { world, repo, until, git, base, MATE, ONE, TWO } = require('./fixtures/handing-over.cjs')

test('a second result that has all it was to be built on is said to have it, and shows only their own changes', async () => {
  const { project, copy, make } = repo('second'), w = world({ steps: [ONE, TWO], project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  make('b.txt'); const one = await keep(copy, project); w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(one)]); w.mark('s1', 'done'); w.accept('s1', 'tides', true); git(project, 'merge', '-q', '--no-ff', '-m', 'in', one)
  fs.writeFileSync(join(project, 'a.txt'), 'owner\n'); git(project, 'commit', '-qam', 'owner'); w.crew.engineer.state = 'idle'; await w.go(); await until(() => w.told('engineer').length > 1)
  git(copy, 'merge', '-q', '-m', 'up', 'main'); make('c.txt'); const two = await keep(copy, project)
  assert.equal(git(project, 'diff', '--name-only', two + '^1', two), 'c.txt')
  w.mark('s2', 'running'); w.report('s2', 'tides', [refTo(two)]); w.crew.engineer.state = 'idle'; await w.go(); await until(() => w.told('first-mate').some(t => t.includes('reported “Add snooze”')))
  assert.ok(!w.crew['first-mate'].thread.at(-1).text.includes('aren’t in it')); assert.equal(w.hand('s2').lacks, undefined)
  // The project moves on in a file they never touched, and it still goes in.
  fs.writeFileSync(join(project, 'a.txt'), 'owner again\n'); git(project, 'commit', '-qam', 'again'); git(project, 'merge', '-q', '--no-ff', '-m', 'in', two)
  assert.equal(fs.readFileSync(join(project, 'a.txt'), 'utf8'), 'owner again\n')
})
test('work he never accepted that lies under an accepted result keeps it out, and it is named', async () => {
  for (const how of ['sent back', 'voyage closed', 'unknown']) {
    const { project, copy, make } = repo('under ' + how), w = world({ steps: [ONE, TWO], project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
    make('bad.txt'); const bad = await keep(copy, project); if (how !== 'unknown') w.report('s1', 'tides', [refTo(bad)]); if (how === 'sent back') w.back('No.')
    if (how === 'voyage closed') { w.all.shut = w.all.tides; w.all.tides = w.all.tides.map(x => x.kind === 'handback' ? { ...x, refs: [] } : x); w.gone.add('shut') }
    make('c.txt'); const two = await keep(copy, project); w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'engineer' } }); w.report('s2', 'tides', [refTo(two)]); w.mark('s2', 'done'); w.accept('s2')
    await until(() => { w.h.follow(); return ['under', 'apart'].includes(w.hand('s2').hand?.state) })
    assert.match((await w.h.bring({ voyage: 'tides', step: 's2' })).wait, how === 'sent back' ? /“Send the reminder”/ : /isn’t in any open Voyage/, how)
    assert.ok(!fs.existsSync(join(project, 'c.txt')))
    // Nobody can accept what isn't in any open Voyage, so then it is asked about, and there is no press for it.
    if (how !== 'sent back') assert.deepEqual(w.asks().filter(a => a[0] === 'apart'), [['apart', 'first-mate', 'Add snooze', undefined]], how)
    if (how !== 'sent back') continue
    // Put right and accepted, it takes the place of what was sent back, with everything under it.
    fs.rmSync(join(copy, 'bad.txt')); const good = await keep(copy, project); w.report('s1', 'tides', [refTo(good)]); w.mark('s1', 'done'); w.accept('s1')
    await until(() => { w.h.follow(); return w.hand('s1').hand?.placed && w.hand('s2').hand?.placed }); assert.ok(fs.existsSync(join(project, 'c.txt')) && !fs.existsSync(join(project, 'bad.txt')))
  }
})
test('a step made on top of one he hasn’t accepted keeps out of the project until he has, however the crew’s copy got there', async () => {
  for (const sentBack of [false, true]) for (const rewritten of [false, true]) {
    const how = [sentBack ? 'sent back' : 'reported', rewritten ? 'rewritten' : 'as made'].join(', '), { project, copy, make } = repo('stack ' + how), w = world({ steps: [ONE, TWO], project }), before = git(project, 'rev-parse', 'HEAD')
    w.approve(); await w.go(); await until(() => w.told('engineer').length)
    make('b.txt'); const one = await keep(copy, project); w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(one)]); w.crew.engineer.state = 'idle'
    // They get the next step while the first still waits for him.
    await w.go(); await until(() => w.told('engineer').includes('To do: Add snooze')); if (sentBack) w.back('No.')
    // The crew member's own commits no longer tell the two steps apart.
    make('c.txt'); if (rewritten) { git(copy, 'reset', '-q', '--soft', before); git(copy, 'commit', '-qm', 'All of it') }
    const two = await keep(copy, project); w.mark('s2', 'running'); w.report('s2', 'tides', [refTo(two)]); assert.equal(git(project, 'diff', '--name-only', two + '^1', two), 'c.txt', how)
    w.mark('s2', 'done'); w.accept('s2'); const held = async () => { await w.until(() => w.hand('s2').hand?.state === 'under'); await w.rest(); assert.deepEqual([w.hand('s2').hand.placed, w.hand('s2').hand.of, git(project, 'rev-parse', 'HEAD'), git(project, 'status', '--porcelain', '--untracked-files=no')], [false, ['“Send the reminder”'], before, ''], how) }
    await held(); w.start(); await held()
    if (sentBack) { fs.writeFileSync(join(copy, 'b.txt'), 'put right\n'); w.report('s1', 'tides', [refTo(await keep(copy, project))]) }
    w.mark('s1', 'done'); w.accept('s1'); await w.until(() => w.hand('s1').hand?.placed && w.hand('s2').hand?.placed)
    assert.equal(fs.readFileSync(join(project, 'b.txt'), 'utf8') === 'put right\n', sentBack, how); assert.ok(fs.existsSync(join(project, 'c.txt')), how)
  }
})
test('it goes to the branch the project was on when the work was given out, and waits while the project is on another', async () => {
  const { project, copy, make } = repo('branches'), w = world({ project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  make('b.txt'); const sha = await keep(copy, project); w.report('s1', 'tides', [refTo(sha)]); w.mark('s1', 'done')
  git(project, 'checkout', '-q', '-b', 'spike'); w.accept(); const see = test => until(() => { w.h.follow(); return test(w.hand().hand) })
  await see(h => h?.why === 'branch'); assert.deepEqual([w.hand().hand.on, w.hand().hand.to, w.asks()], ['spike', 'main', [['apart', 'first-mate', 'Send the reminder', 'bring']]])
  git(project, 'merge', '-q', '--no-ff', '-m', 'in', sha); for (let i = 0; i < 15; i++) { w.h.follow(); await new Promise(go => setTimeout(go, 20)) }
  assert.deepEqual([w.hand().hand.why, w.hand().hand.branch], ['branch', 'main'], 'in spike isn’t in main')
  git(project, 'checkout', '-q', 'main'); w.h.again(w.h.asking()[0].on)
  await see(h => h?.placed); assert.deepEqual([w.hand().hand.branch, fs.existsSync(join(project, 'b.txt'))], ['main', true])
})
test('a result with no files kept says so to First mate, and one made without his accepted work says so to him', async () => {
  const { project, make, copy } = repo('lacks'), w = world({ steps: [ONE, { ...TWO, needs: ['s1'] }], project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  w.report(); w.crew.engineer.state = 'idle'; await w.go(); await until(() => w.told('first-mate').length)
  assert.match(w.crew['first-mate'].thread[0].text, /No files were kept with it/)
  // Accepted work that its copy never got, as when that was made in another copy.
  const other = join(project, '.claude/worktrees/other'); git(project, 'worktree', 'add', '-q', '-b', 'other', other); fs.writeFileSync(join(other, 'o.txt'), 'o\n')
  const y = world({ steps: [ONE, { ...TWO, needs: ['s1'] }], project }); y.approve(); await y.go(); await until(() => y.told('engineer').length)
  y.report('s1', 'tides', [refTo(await keep(other, project))]); y.mark('s1', 'done'); y.accept(); y.crew.engineer.state = 'idle'; await y.go(); await until(() => y.told('engineer').length > 1)
  make('c.txt'); y.mark('s2', 'running'); y.crew['first-mate'].takes = 'sending'; y.report('s2', 'tides', [refTo(await keep(copy, project))]); y.crew.engineer.state = 'idle'; await y.go(); await until(() => y.hand('s2').lacks)
  assert.deepEqual(y.hand('s2').lacks, { of: ['Send the reminder'], told: false })
  const mate = y.crew['first-mate']; await until(() => y.told('first-mate').some(t => t.includes('Add snooze'))); for (const k in mate.how) mate.how[k] = 'sent'
  assert.equal(y.hand('s2').lacks.told, true)
})
test('accepted work goes in by itself, once, with First mate gone and the crew’s copies untracked there, and not again when the owner takes it out', async () => {
  const { project, copy, make } = repo('alone'), w = world({ project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  make('b.txt'); const sha = await keep(copy, project); w.report('s1', 'tides', [refTo(sha)]); w.mark('s1', 'done'); w.crew.engineer.state = 'idle'
  assert.match(git(project, 'status', '--short'), /\.claude\//)
  for (let i = 0; i < 10; i++) { w.h.follow(); await new Promise(go => setTimeout(go, 20)) } assert.ok(!fs.existsSync(join(project, 'b.txt')), 'not before it is accepted')
  w.accept(); await until(() => { w.h.follow(); return w.hand().hand?.placed })
  assert.deepEqual([git(project, 'log', '-1', '--format=%s'), git(project, 'rev-parse', 'HEAD^2'), w.asks(), w.told('first-mate').filter(t => /clash/.test(t))], ['Merge “Send the reminder” from the Voyage “Tide reminders”', sha, [], []])
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); const tip = git(project, 'rev-parse', 'HEAD'); w.start()
  await until(() => { w.h.follow(); return w.hand().hand?.state === 'taken' }); await new Promise(go => setTimeout(go, 300)); w.h.follow(); await new Promise(go => setTimeout(go, 300))
  assert.deepEqual([git(project, 'rev-parse', 'HEAD'), w.asks()], [tip, []])
})
test('work accepted before the app put any in waits for a press', async () => {
  const { project, copy, make } = repo('before'), w = world({ project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  make('b.txt'); w.report('s1', 'tides', [refTo(await keep(copy, project))]); w.mark('s1', 'done'); w.accept('s1', 'tides', true)
  await until(() => { w.h.follow(); return w.hand().hand?.state === 'apart' }); assert.ok(!fs.existsSync(join(project, 'b.txt')))
  assert.equal(w.h.again('another'), false); assert.equal(w.h.again(w.h.asking()[0].on), true); await until(() => { w.h.follow(); return w.hand().hand?.placed })
})
test('a clash leaves the project as it was, First mate is told once, and what it settled goes in once the owner accepts that', async () => {
  const { project, copy, make } = repo('clash'), w = world({ project }), mate = w.crew['first-mate']; w.approve(); await w.go(); await until(() => w.told('engineer').length)
  fs.writeFileSync(join(copy, 'a.txt'), 'theirs\n'); make('b.txt'); const sha = await keep(copy, project); w.report('s1', 'tides', [refTo(sha)]); w.mark('s1', 'done'); w.crew.engineer.state = 'idle'
  fs.writeFileSync(join(project, 'a.txt'), 'mine\n'); git(project, 'commit', '-qam', 'Mine'); const tip = git(project, 'rev-parse', 'HEAD')
  mate.busy = undefined; w.accept(); await until(() => { w.h.follow(); return w.told('first-mate').some(t => t.includes('clashes')) })
  const told = mate.thread.at(-1).text; assert.ok(told.includes(tip) && told.includes(sha) && /Files that both have changed, which the owner didn’t write:\n> a\.txt\n/.test(told) && told.includes('never in the project'), told)
  assert.deepEqual([git(project, 'rev-parse', 'HEAD'), fs.readFileSync(join(project, 'a.txt'), 'utf8'), fs.existsSync(join(project, 'b.txt')), w.hand().hand.state, w.asks()], [tip, 'mine\n', false, 'clash', []])
  w.start(); await w.go(); await until(() => { w.h.follow(); return w.hand().hand?.state === 'clash' }); assert.equal(w.told('first-mate').filter(t => t.includes('clashes')).length, 1)
  // It ends its turn without settling it, and the owner is told.
  mate.state = 'idle'; w.skip += 31_000; await w.go(); w.skip += 11_000; assert.deepEqual(w.asks(), [['clash', 'first-mate', 'Send the reminder', undefined]])
  const own = join(project, '.claude/worktrees/first-mate'); git(project, 'worktree', 'add', '-q', '-b', 'first-mate', own, tip)
  assert.throws(() => git(own, 'merge', '-q', sha)); fs.writeFileSync(join(own, 'a.txt'), 'mine and theirs\n'); git(own, 'commit', '-qam', 'Settled'); const settled = await keep(own, project), before = w.told('first-mate').length
  const given = w.put('tides', MATE, 'assignment', { step: 's1', holder: { role: 'first-mate' } }); w.put('tides', MATE, 'handback', { assignment: given.id, outcome: 'I kept both.' }, { refs: [refTo(settled)] }); await w.go()
  for (let i = 0; i < 10; i++) { w.h.follow(); await new Promise(go => setTimeout(go, 20)) }
  assert.deepEqual([git(project, 'rev-parse', 'HEAD'), w.asks(), w.told('first-mate').length], [tip, [], before], 'the owner has it to accept, and First mate isn’t told of its own report')
  w.accept(); await until(() => { w.h.follow(); return w.hand().hand?.placed })
  assert.deepEqual([fs.readFileSync(join(project, 'a.txt'), 'utf8'), fs.existsSync(join(project, 'b.txt')), git(project, 'rev-parse', 'HEAD^2')], ['mine and theirs\n', true, settled])
})
test('two steps accepted right after each other go in one after the other', async () => {
  const { project } = repo('two'), w = world({ steps: [ONE, { ...TWO, role: 'engineer' }], project }); w.approve(); await w.go(); await until(() => w.told('engineer').length)
  const made = []
  for (const [step, file] of [['s1', 'x.txt'], ['s2', 'y.txt']]) {
    const at = join(project, '.claude/worktrees', step); git(project, 'worktree', 'add', '-q', '-b', step, at, 'main'); fs.writeFileSync(join(at, file), file); if (step === 's2') w.put('tides', MATE, 'assignment', { step, holder: { role: 'engineer' } })
    made.push(await keep(at, project)); w.report(step, 'tides', [refTo(made.at(-1))]); w.mark(step, 'done')
  }
  w.accept('s1'); w.accept('s2'); await until(() => { w.h.follow(); return w.hand('s1').hand?.placed && w.hand('s2').hand?.placed })
  assert.deepEqual(git(project, 'log', '--first-parent', '--format=%P', 'main').split('\n').slice(0, 2).map(p => p.split(' ')[1]), made.toReversed())
})

// ---- Accepted work is followed until it is in, or he leaves it out ----
const ready_ = async (name, steps, more = () => {}, first = 'b.txt') => {
  const r = repo(name), w = world({ project: r.project, ...(steps ? { steps } : {}) }), put = file => fs.existsSync(join(r.project, file))
  w.approve(); await w.go(); await w.until(() => w.told('engineer').length); more(r.copy); r.make(first)
  const sha = await keep(r.copy, r.project)
  w.report('s1', 'tides', [refTo(sha)]); w.mark('s1', 'done'); w.crew.engineer.state = 'idle'
  const row = () => w.h.asking().find(a => a.kind === 'apart'), dirty = () => fs.writeFileSync(join(r.project, 'a.txt'), 'his\n'), tidy = () => git(r.project, 'checkout', '-q', 'a.txt')
  return { ...r, w, sha, put, row, dirty, tidy, merges: () => git(r.project, 'rev-list', '--first-parent', '--merges', '--count', 'HEAD') }
}
test('work he took out again is said to be out, isn’t offered again, and the next step isn’t told to build on it', async () => {
  for (const how of ['revert', 'reset']) {
    const { w, project, put, row } = await ready_('out-' + how.length, [ONE, { ...TWO, needs: ['s1'] }])
    w.crew.engineer.busy = false; w.accept(); await w.until(() => w.hand().hand?.placed)
    if (how === 'revert') git(project, 'revert', '--no-edit', '-m', '1', 'HEAD'); else git(project, 'reset', '-q', '--hard', 'HEAD^1')
    await w.until(() => w.hand().hand?.state === 'taken')
    assert.deepEqual([w.hand().hand.branch, w.hand().hand.bring, row()], ['main', undefined, undefined], how)
    w.start(); await w.until(() => w.hand().hand?.state === 'taken'); await w.rest()
    assert.equal(put('b.txt'), false, how)
    assert.match((await w.h.bring({ voyage: 'tides', step: 's1' })).taken_out, /it has been taken out since/)
  }
  const { w, project } = await ready_('out-next', [ONE, { ...TWO, needs: ['s1'] }])
  w.crew.engineer.known = false; w.accept(); await w.until(() => w.hand().hand?.placed)
  git(project, 'revert', '--no-edit', '-m', '1', 'HEAD'); await w.until(() => w.hand().hand?.state === 'taken')
  w.crew.engineer.known = true; await w.until(() => w.told('engineer').length > 1)
  const said = w.crew.engineer.thread.at(-1).text
  assert.match(said, /was left out of the project or taken out since\. Don’t build on it or bring it back[^]*\n- “Send the reminder”/)
  assert.doesNotMatch(said, /the accepted work on “Send the reminder”/)
})
test('with a step under way that was to be built on what he took out, First mate is told once, and the step given anew leaves it out', async () => {
  const { w, project } = await ready_('out-under-way', [ONE, { ...TWO, needs: ['s1'] }]), first = () => w.told('first-mate').filter(t => t.includes('“Send the reminder” was left out of the project or taken out since'))
  w.accept(); await w.until(() => w.told('engineer').length > 1 && w.hand().hand?.placed); w.mark('s2', 'running'); await w.rest()
  assert.deepEqual([w.hand('s2').hand.state, first().length], ['working', 0])
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); await w.until(() => first().length); w.start(); await w.rest()
  assert.equal(first().length, 1)
  assert.match(w.crew['first-mate'].thread.findLast(i => i.text.includes('taken out since')).text, /was told to build “Add snooze” on it/)
  w.mark('s2', 'held', MATE, 'tides', 'It has to do without.'); w.crew.engineer.state = 'idle'; await w.go(); w.crew.engineer.state = 'idle'; w.mark('s2', 'waiting', MATE)
  await w.until(() => w.told('engineer').filter(t => t === 'To do: Add snooze').length === 2)
  assert.doesNotMatch(w.crew.engineer.thread.at(-1).text, /the accepted work on “Send the reminder”/)
  assert.match(w.crew.engineer.thread.at(-1).text, /Don’t build on it or bring it back/); await w.rest(); assert.equal(first().length, 1)
})
test('accepted work nobody can find any more is said, and so is a project nobody can look in', async () => {
  const { w, project, row } = await ready_('lost-work')
  w.all.tides.findLast(x => x.kind === 'handback').refs = [refTo('0'.repeat(39) + '1')]
  w.accept(); await w.until(row)
  assert.deepEqual([row().apart.why, row().press, !!row().apart.leave], ['gone', undefined, true])
  const other = await ready_('unseen'); fs.renameSync(join(other.project, '.git'), join(other.project, 'git-away')); other.w.accept(); await other.w.until(other.row)
  assert.deepEqual([other.row().apart.why, other.row().press], ['unseen', undefined])
  fs.renameSync(join(other.project, 'git-away'), join(other.project, '.git')); await other.w.until(() => other.put('b.txt'))
  assert.equal(other.row(), undefined)
})
test('closed with accepted work still waiting, a Voyage keeps its row, over a restart too, and the work goes in', async () => {
  const { w, put, row, dirty, tidy } = await ready_('closed')
  dirty(); w.accept(); await w.until(row); w.gone.add('tides')
  await w.until(row); w.start(); await w.until(row)
  assert.deepEqual([row().voyage, row().title, row().apart.why], ['tides', 'Send the reminder', 'dirty'])
  const read = w.reads; await w.rest(); assert.equal(w.reads, read, 'read only when more is recorded')
  tidy(); assert.equal(w.h.again(row().on), true); await w.until(() => put('b.txt')); await w.rest()
  assert.equal(row(), undefined)
  // Closed before it even began.
  const b = await ready_('closed-first'); b.w.accept(); b.w.gone.add('tides'); await b.w.until(() => b.put('b.txt'))
})
test('a clash in a Voyage that closed goes to First mate with how to open it again', async () => {
  const { w, project } = await ready_('closed-clash')
  fs.writeFileSync(join(project, 'b.txt'), 'other\n'); git(project, 'add', '.'); git(project, 'commit', '-qm', 'His')
  w.accept(); w.gone.add('tides'); await w.until(() => w.told('first-mate').some(t => /clashes/.test(t)))
  assert.match(w.crew['first-mate'].thread.at(-1).text, /open it again with voyage_brief first/)
})
test('accepted work of a step the plan dropped doesn’t go in by itself, and he is asked', async () => {
  for (const press of ['bring', 'leave']) {
    const { w, put, row } = await ready_('dropped-' + press, [ONE, TWO])
    w.crew.engineer.state = 'working'; w.accept(); w.skip += 100_000; w.plan([TWO]); await w.until(row); await w.rest()
    assert.deepEqual([put('b.txt'), row().title, row().apart.why, row().press], [false, 'Send the reminder', 'dropped', 'bring'])
    assert.equal(w.h.dropped('tides')[0].title, 'Send the reminder')
    w.skip += 100_000
    if (press === 'bring') { assert.equal(w.h.again(row().on), true); await w.until(() => put('b.txt')); await w.rest(); assert.equal(row(), undefined) }
    else {
      assert.equal(w.h.leave(row().apart.leave), true); await w.rest()
      assert.deepEqual([put('b.txt'), row(), w.h.dropped('tides')[0].hand.state], [false, undefined, 'left'])
    }
  }
})
test('what he leaves out stays out, over a restart too and beneath other work, until he puts it in', async () => {
  const { w, copy, project, make, put, row, dirty, tidy } = await ready_('left', [ONE, TWO])
  dirty(); w.accept(); await w.until(row)
  assert.equal(w.h.leave('another'), false); assert.equal(w.h.leave(row().apart.leave), true); tidy(); w.start(); await w.until(() => w.hand().hand?.state === 'left'); await w.rest()
  assert.deepEqual([put('b.txt'), row(), (await w.h.bring({ voyage: 'tides', step: 's1' })).left_out?.length > 0], [false, undefined, true])
  await w.until(() => w.told('engineer').length > 1); make('c.txt'); w.report('s2', 'tides', [refTo(await keep(copy, project))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'; w.accept('s2')
  await w.until(row); await w.rest()
  assert.deepEqual([put('b.txt'), put('c.txt'), row().title, row().apart.why, row().apart.of], [false, false, 'Add snooze', 'kept', ['“Send the reminder”']])
  assert.equal(w.h.again(w.hand().hand.bring), true); await w.until(() => put('b.txt') && put('c.txt'))
})
test('it is looked for on the branch it went to, whichever the project is on now', async () => {
  const { w, project, row } = await ready_('switched'); git(project, 'branch', 'spike')
  w.accept(); await w.until(() => w.hand().hand?.placed); git(project, 'checkout', '-q', 'spike'); await w.rest()
  assert.deepEqual([w.hand().hand.placed, w.hand().hand.branch, row()], [true, 'main', undefined])
})
test('with the branch it was meant for gone, he is asked before it goes to another', async () => {
  const { w, project, put, row } = await ready_('renamed'); git(project, 'checkout', '-q', '-b', 'spike'); git(project, 'branch', '-D', 'main')
  w.accept(); await w.until(row); await w.rest()
  assert.deepEqual([put('b.txt'), row().apart.why, row().apart.to, row().apart.on], [false, 'lost', 'main', 'spike'])
  assert.equal(w.h.again(row().on), true); await w.until(() => put('b.txt')); await w.rest()
  assert.deepEqual([w.hand().hand.branch, row()], ['spike', undefined])
})
test('a merge he undid isn’t made again when what came of it was never written down', async () => {
  const { w, project, put } = await ready_('unwritten'); w.accept(); await w.until(() => w.hand().hand?.placed)
  const file = join(w.folder, 'merges-v1.jsonl'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').split('\n').filter(l => !l.includes('"came"')).join('\n'))
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); w.start(); await w.until(() => w.hand().hand?.state === 'taken'); await w.rest()
  assert.equal(put('b.txt'), false)
  // One that never reached the branch is made.
  const b = await ready_('never'); b.dirty(); const key = b.w.accept().key; log(b.w.folder).making(key, b.w.ins[key][0], '1'.repeat(40)); b.tidy(); b.w.start(); await b.w.until(() => b.put('b.txt'))
})
test('with no history of the branch, whether one about to go in got there isn’t known, so he is asked, and it goes in when he says', async () => {
  const { w, project, put, row, dirty, tidy } = await ready_('no-history'); dirty(); const key = w.accept().key; log(w.folder).making(key, w.ins[key][0], '1'.repeat(40))
  git(project, 'config', 'core.logAllRefUpdates', 'false'); fs.rmSync(join(project, '.git/logs'), { recursive: true }); tidy(); w.start(); await w.until(row); await w.rest()
  assert.deepEqual([row().apart.why, row().press, put('b.txt')], ['unsure', 'bring', false])
  assert.equal(w.h.again(row().on), true); await w.until(() => w.hand().hand?.placed); assert.equal(put('b.txt'), true)
})
test('a merge is known to have never got there only while Git’s history of the branch has no gap since', async () => {
  for (const gap of [false, true]) {
    const { w, project, put, dirty, tidy, row } = await ready_('gap-' + gap); dirty(); const key = w.accept().key; log(w.folder).making(key, w.ins[key][0], '1'.repeat(40)); tidy()
    for (const m of ['One', 'Two']) git(project, 'commit', '-q', '--allow-empty', '-m', m)
    const file = join(project, '.git/logs/refs/heads/main'), lines = fs.readFileSync(file, 'utf8').split('\n')
    // Both are from after it was begun, and Git dropped the first.
    for (const n of [1, 2]) lines[n] = lines[n].replace(/> (\d+) /, (_, t) => `> ${+t + 5} `)
    fs.writeFileSync(file, lines.filter((l, n) => !gap || n !== 1).join('\n'))
    w.start(); await w.until(() => gap ? row() : w.hand().hand?.placed); await w.rest(); assert.deepEqual([put('b.txt'), row()?.apart.why], gap ? [false, 'unsure'] : [true, undefined])
  }
})
test('work that was stopped before it got there was never in, with or without Git’s history of the branch', async () => {
  const { w, project, put, row } = await ready_('stopped'), link = fs.linkSync, lock = join(project, '.git/index.lock')
  git(project, 'config', 'core.logAllRefUpdates', 'false'); fs.rmSync(join(project, '.git/logs'), { recursive: true })
  fs.linkSync = (a, b) => { if (String(b).endsWith('index.lock') && !fs.existsSync(lock)) fs.writeFileSync(lock, 'his'); return link(a, b) }
  try { w.accept(); await w.until(row); await w.rest() } finally { fs.linkSync = link }
  assert.deepEqual([row().apart.why, row().apart.on, w.hand().hand.state], ['busy', '.git/index.lock', 'apart'])
  fs.rmSync(lock); assert.equal(w.h.again(row().on), true); await w.until(() => w.hand().hand?.placed); assert.equal(put('b.txt'), true)
})
test('once taken out it stays out, whatever he does to its files next, until its work is back', async () => {
  const { w, project } = await ready_('stays-out', [ONE], copy => { fs.writeFileSync(join(copy, 'a.txt'), 'one\nwork\n') }), state = () => w.hand().hand?.state, his = (text, m) => { fs.writeFileSync(join(project, 'a.txt'), text); git(project, 'commit', '-qam', m) }
  w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
  his('his\none\nwork\n', 'More'); await w.rest(); assert.equal(w.hand().hand.placed, true)
  // Undone with his own change beside it, so the files aren’t as they were before.
  git(project, 'revert', '--no-edit', '-m', '1', merge); await w.until(() => state() === 'taken')
  his('his next\n', 'Next'); await w.rest(); assert.equal(state(), 'taken')
  assert.equal((await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project, false)
  w.start(); await w.rest(); assert.equal(state(), 'taken')
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); git(project, 'revert', '--no-edit', 'HEAD'); await w.until(() => w.hand().hand?.placed)
  his('again\n', 'Again'); w.start(); await w.until(() => w.hand().hand); await w.rest(); assert.equal(w.hand().hand.placed, true)
})
test('moved, edited or deleted by hand it is still in the project, its files are said to have changed, and nothing more is made of it', async () => {
  const his = { moved: p => git(p, 'mv', 'b.txt', 'c.txt'), edited: p => fs.writeFileSync(join(p, 'b.txt'), 'his\n'), deleted: p => git(p, 'rm', '-q', 'b.txt') }
  for (const how in his) {
    const { w, project, row } = await ready_('by-hand-' + how, [ONE, { ...TWO, needs: ['s1'] }]); w.crew.engineer.known = false
    w.accept(); await w.until(() => w.hand().hand?.placed); assert.equal(w.hand().hand.changed, undefined, how)
    fs.writeFileSync(join(project, 'other.txt'), 'his\n'); git(project, 'add', 'other.txt'); git(project, 'commit', '-qm', 'Another file'); await w.rest(); assert.equal(w.hand().hand.changed, undefined, how)
    his[how](project); git(project, 'commit', '-qam', 'His'); await w.until(() => w.hand().hand.changed); w.start(); await w.until(() => w.hand().hand?.changed); await w.rest()
    assert.deepEqual([w.hand().hand.state, w.hand().hand.placed, row()], ['accepted', true, undefined], how)
    assert.deepEqual(await w.h.bring({ voyage: 'tides', step: 's1' }), { in_the_project: true, branch: 'main', since: 'Its files have changed since.' }, how)
    w.crew.engineer.known = true; await w.until(() => w.told('engineer').length > 1); assert.doesNotMatch(w.crew.engineer.thread.at(-1).text, /taken out since/, how)
  }
})
test('no program the project’s settings name for showing changes or signatures is started, from the copy to the project and after', async () => {
  const ran = join(base, 'planted-ran'), program = join(base, 'planted.sh'), bare = (dir, input, ...args) => execFileSync('/usr/bin/git', ['-C', dir, ...args], { input, encoding: 'utf8' }).trim()
  // One that says the same of every file would make a changed one look as it was.
  fs.writeFileSync(program, `#!/bin/sh\necho "$@" >> '${ran}'\necho same\n`, { mode: 0o755 })
  const { w, project, sha } = await ready_('planted', [ONE], copy => {
    fs.writeFileSync(join(copy, '../../../.git/info/attributes'), '*.txt diff=his\n')
    for (const [key, value] of [['log.showSignature', 'true'], ['gpg.program', program], ['diff.external', program], ['diff.his.textconv', program]]) git(copy, 'config', key, value)
    fs.writeFileSync(join(copy, 'signed.txt'), 'signed\n'); git(copy, 'add', '.'); git(copy, 'commit', '-qm', 'Signed')
    const signed = bare(copy, git(copy, 'cat-file', 'commit', 'HEAD').replace('\n\n', '\ngpgsig -----BEGIN PGP SIGNATURE-----\n \n iQ\n -----END PGP SIGNATURE-----\n\n') + '\n', 'hash-object', '-t', 'commit', '-w', '--stdin')
    git(copy, 'reset', '-q', '--soft', signed)
  })
  const quiet = when => assert.equal(fs.existsSync(ran) ? fs.readFileSync(ran, 'utf8') : '', '', when)
  quiet('keeping it'); const files = reader(() => [project]); await files.find([{ refs: [refTo(sha)] }]); assert.ok(files.of([refTo(sha)]).files.length); quiet('reading it')
  // Git lets that one go first, so the other wouldn’t be seen to start.
  git(project, 'config', '--unset', 'diff.external')
  w.accept(); await w.until(() => w.hand().hand?.placed); quiet('putting it in'); fs.writeFileSync(join(project, 'b.txt'), 'his\n'); git(project, 'commit', '-qam', 'His')
  await w.until(() => w.hand().hand.changed); git(project, 'rm', '-q', 'b.txt'); git(project, 'commit', '-qm', 'Out', '-m', `This reverts commit ${sha}.`); await w.until(() => w.hand().hand?.state === 'taken'); quiet('looking at it since')
  // The program does start when asked for, or none of this says anything.
  bare(project, '', 'log', '--format=%H', sha); assert.notEqual(fs.existsSync(ran), false)
})
test('whatever the project’s settings say of how Git shows merges and searches, a merge that brought work back counts, and no program starts', async () => {
  for (const how of ['off', 'remerge']) {
    const ran = join(base, 'redone-' + how), { w, project } = await ready_('merges-' + how), his = (text, m) => { fs.writeFileSync(join(project, 'b.txt'), text); git(project, 'add', 'b.txt'); git(project, 'commit', '-qm', m) }
    const state = () => w.hand().hand?.state; w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD'), came = fs.readFileSync(join(project, 'b.txt'), 'utf8')
    for (const [key, value] of [['log.diffMerges', how], ['grep.patternType', 'fixed'], ['merge.his.driver', `echo ran >> '${ran}'; false`]]) git(project, 'config', key, value)
    git(project, 'revert', '--no-edit', '-m', '1', merge); await w.until(() => state() === 'taken')
    // Two that clash, and only the merge of them has the file as it came.
    git(project, 'checkout', '-q', '-b', 'side'); his('side\n', 'Side'); git(project, 'checkout', '-q', 'main'); his('main\n', 'Main'); assert.throws(() => git(project, 'merge', '-q', '--no-ff', 'side'))
    his(came, 'Both'); his('more\n', 'Edit'); fs.writeFileSync(join(project, '.git/info/attributes'), '*.txt merge=his\n')
    await w.until(() => w.hand().hand?.changed); assert.deepEqual([state(), w.hand().hand.placed, fs.existsSync(ran)], ['accepted', true, false], how)
    // The program does start when the merge is redone, or none of this says anything.
    git(project, 'log', '--remerge-diff', '--format=%H'); assert.equal(fs.existsSync(ran), true)
  }
})
test('a filter the project’s settings came to name since the copy was made isn’t started until the owner has said so', { todo: 'before hosted crew can start, see docs/engineering-notes.md' }, async () => {
  const { project, copy, make } = repo('filter'), ran = join(base, 'filter-ran'); make('b.txt')
  fs.writeFileSync(join(project, '.git/info/attributes'), '*.md filter=his\n'); git(copy, 'config', 'filter.his.clean', `echo ran >> '${ran}'; cat`)
  fs.writeFileSync(join(copy, 'notes.md'), 'one\n'); await keep(copy, project).catch(() => {})
  assert.equal(fs.existsSync(ran), false)
})
test('many commits that each say many times they revert the one before are gone through at once', async () => {
  const { w, project } = await ready_('chain'); w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
  fs.writeFileSync(join(project, 'b.txt'), 'his\n'); git(project, 'add', 'b.txt'); await w.rest()
  // Built beside the branch, which then has them all at once. The last one is an odd one, so the merge is undone.
  let on = git(project, 'write-tree'), at = merge
  for (let i = 0; i < 25; i++) at = git(project, 'commit-tree', on, '-p', at, '-m', 'Tidy', '-m', Array(20).fill(`This reverts commit ${at}.`).join('\n'))
  git(project, 'reset', '-q', '--hard', at); const since = Date.now(); await w.until(() => w.hand().hand?.state === 'taken'); assert.ok(Date.now() - since < 10_000)
})
test('work that came back after a revert, or never left, is in the project however its files change next', async () => {
  const edit = p => { fs.writeFileSync(join(p, 'b.txt'), 'more\n'); git(p, 'add', 'b.txt'); git(p, 'commit', '-qm', 'Edit') }, says = sha => `This reverts commit ${sha}.`
  const ways = {
    'put back by hand': (p, m) => { git(p, 'revert', '--no-edit', '-m', '1', m); git(p, 'checkout', '-q', m, '--', 'b.txt'); git(p, 'commit', '-qm', 'Back') },
    'a squash that quotes a revert and its reapply': (p, m) => { fs.writeFileSync(join(p, 'q.txt'), 'q\n'); git(p, 'add', 'q.txt'); git(p, 'commit', '-qm', 'Fix', '-m', says(m), '-m', says('a'.repeat(40))) },
  }
  for (const how in ways) {
    const { w, project } = await ready_('back-' + how.length); w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
    ways[how](project, merge); edit(project); await w.until(() => w.hand().hand?.changed); assert.deepEqual([w.hand().hand.state, w.hand().hand.placed], ['accepted', true], how)
    // Out for good, and it is out.
    git(project, 'rm', '-q', 'b.txt'); git(project, 'commit', '-qm', 'Out', '-m', says(merge)); await w.until(() => w.hand().hand?.state === 'taken')
  }
})
test('after a squash and Put it in, taking the squash back says that its files have changed', async () => {
  const { w, project, put, row } = await ready_('squash-back'); w.accept(); await w.until(() => w.hand().hand?.placed)
  git(project, 'reset', '-q', '--soft', 'HEAD^1'); git(project, 'commit', '-qm', 'In one'); const one = git(project, 'rev-parse', 'HEAD'); await w.until(row)
  assert.equal(w.h.again(row().on), true); await w.until(() => w.hand().hand?.placed); assert.equal(w.hand().hand.changed, undefined)
  git(project, 'revert', '--no-edit', one); await w.until(() => w.hand().hand?.changed); assert.deepEqual([put('b.txt'), w.hand().hand.state], [false, 'accepted'])
})
test('merged by the owner’s own hand and then squashed, he is asked, and what waits for that says so only while he is', async () => {
  for (const how of ['clash', 'before']) {
    const { w, project, copy, make, sha, row } = await ready_('own-hand-' + how, [ONE, TWO])
    if (how === 'clash') { fs.writeFileSync(join(project, 'b.txt'), 'his\n'); git(project, 'add', 'b.txt'); git(project, 'commit', '-qm', 'His'); w.accept(); await w.until(() => w.hand().hand?.state === 'clash'); assert.throws(() => git(project, 'merge', '-q', '--no-ff', sha)); fs.writeFileSync(join(project, 'b.txt'), 'both\n'); git(project, 'add', 'b.txt'); git(project, 'commit', '-qm', 'Settled') }
    // Accepted before the app put anything in by itself.
    else { w.accept('s1', 'tides', true); git(project, 'merge', '-q', '--no-ff', '-m', 'By hand', sha) }
    await w.until(() => w.hand().hand?.placed); git(project, 'reset', '-q', '--soft', 'HEAD^1'); git(project, 'commit', '-qm', 'In one'); await w.until(row)
    assert.deepEqual([row().title, row().apart.why], ['Send the reminder', 'rewritten'], how)
    git(copy, 'checkout', '-q', '--detach', sha); make('c.txt'); w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'engineer' } }); w.report('s2', 'tides', [refTo(await keep(copy, project))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'; w.accept('s2')
    await w.until(() => w.hand('s2').hand?.why === 'asked'); await w.rest(); w.start(); await w.until(() => w.hand('s2').hand?.why === 'asked'); await w.rest()
    assert.deepEqual([w.hand('s2').hand.of, row().title], [['“Send the reminder”'], 'Send the reminder'], how)
    assert.equal(w.h.leave(row().apart.leave), true); await w.until(() => row()?.apart.why === 'kept'); await w.rest()
  }
})
test('a commit that only says it reverts the work takes nothing out', async () => {
  const { w, project } = await ready_('claims'), says = sha => git(project, 'commit', '-q', '--allow-empty', '-m', 'Tidy', '-m', `This reverts commit ${sha}.`)
  w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
  says(merge); says(git(project, 'rev-parse', merge + '^2')); w.start(); await w.until(() => w.hand().hand?.state !== 'coming' && w.hand().hand); await w.rest()
  assert.deepEqual([w.hand().hand.state, w.hand().hand.placed, w.hand().hand.changed, (await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project], ['accepted', true, undefined, true])
  // One that does it, too.
  git(project, 'revert', '--no-edit', '-m', '1', merge); await w.until(() => w.hand().hand?.state === 'taken')
})
test('with the branch’s history written anew he is asked once, and either answer settles it', async () => {
  for (const says of ['bring', 'leave']) {
    const { w, project, put, row } = await ready_('anew-' + says); w.accept(); await w.until(() => w.hand().hand?.placed)
    git(project, 'reset', '-q', '--soft', 'HEAD^1'); git(project, 'commit', '-qm', 'In one'); await w.until(row); w.start(); await w.until(row); await w.rest()
    assert.deepEqual([row().apart.why, row().press, !!row().apart.leave, w.asks().length], ['rewritten', 'bring', true, 1])
    assert.equal((await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project, 'unknown')
    assert.equal(says === 'bring' ? w.h.again(row().on) : w.h.leave(row().apart.leave), true)
    await w.until(() => says === 'bring' ? w.hand().hand?.placed : w.hand().hand?.state === 'left'); w.start(); await w.until(() => w.hand().hand); await w.rest()
    assert.deepEqual([row(), put('b.txt'), w.hand().hand.state], [undefined, true, says === 'bring' ? 'accepted' : 'left'])
    if (says === 'leave') assert.equal((await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project, 'unknown')
  }
})
test('a file that isn’t text is still in when he changes it, and out once taken back', async () => {
  const bytes = n => Buffer.from([0, n, 0, 255]), { w, project } = await ready_('bytes', [ONE], copy => fs.writeFileSync(join(copy, 'a.txt'), bytes(1)))
  w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
  fs.rmSync(join(project, 'b.txt')); fs.writeFileSync(join(project, 'a.txt'), bytes(2)); git(project, 'commit', '-qam', 'His'); await w.rest(); assert.equal(w.hand().hand.placed, true)
  git(project, 'revert', '--no-edit', 'HEAD'); git(project, 'revert', '--no-edit', '-m', '1', merge); await w.until(() => w.hand().hand?.state === 'taken')
})
test('taken out on a branch that was merged since, it is out', async () => {
  const { w, project } = await ready_('out-aside'); w.accept(); await w.until(() => w.hand().hand?.placed)
  git(project, 'checkout', '-q', '-b', 'aside'); git(project, 'revert', '--no-edit', '-m', '1', 'HEAD'); git(project, 'checkout', '-q', 'main')
  git(project, 'commit', '-q', '--allow-empty', '-m', 'His'); await w.rest(); assert.equal(w.hand().hand.placed, true)
  git(project, 'merge', '-q', '--no-edit', 'aside'); await w.until(() => w.hand().hand?.state === 'taken')
  // And so it is when all that is brought into an older branch, which main then follows.
  fs.writeFileSync(join(project, 'b.txt'), 'mine\n'); git(project, 'add', 'b.txt'); git(project, 'commit', '-qm', 'Mine'); git(project, 'checkout', '-q', '-b', 'older', git(project, 'rev-list', '--max-parents=0', 'HEAD'))
  git(project, 'commit', '-q', '--allow-empty', '-m', 'Older'); git(project, 'merge', '-q', '--no-edit', 'main'); git(project, 'checkout', '-q', 'main'); git(project, 'merge', '-q', '--ff-only', 'older')
  w.start(); await w.until(() => w.hand().hand); await w.rest(); assert.equal(w.hand().hand.state, 'taken')
})
test('a file whose name begins with a space is in once it is in', async () => {
  const { w, put } = await ready_('space', [ONE], undefined, ' b.txt'); w.accept(); await w.until(() => put(' b.txt') && w.hand().hand?.state !== 'coming'); await w.rest()
  assert.deepEqual([w.hand().hand.state, w.hand().hand.placed], ['accepted', true])
})
test('without that line on disk nothing is merged', async () => {
  const { w, put, row } = await ready_('no-line'), file = join(w.folder, 'merges-v1.jsonl'); fs.chmodSync(file, 0o400)
  try { w.accept(); await w.until(row); assert.deepEqual([put('b.txt'), row().apart.why], [false, 'other']) } finally { fs.chmodSync(file, 0o600) }
})
test('halfway in and unable to go back, it says so, tries again only when something changed, and then goes in', async () => {
  const { w, project, put, row, merges } = await ready_('half', [ONE]), stage = join(project, '.git/marlotte-merge'), real = fs.unlinkSync, link = fs.linkSync
  // The disk's free space counts as something that changed, and this Mac's own moves while others build.
  const room = fs.statfsSync, free = room(project); fs.statfsSync = () => free
  let tries = 0
  fs.linkSync = (a, b) => { if (String(b).endsWith('/b.txt')) { real(join(stage, 'index')); throw Object.assign(Error('first'), { code: 'EIO' }) } return link(a, b) }
  fs.unlinkSync = f => { if (String(f).endsWith('index.lock')) { tries++; throw Object.assign(Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }) } return real(f) }
  try {
    w.accept(); await w.until(row); await w.rest()
    assert.deepEqual([row().apart.why, row().press, fs.existsSync(join(stage, 'note.json')), tries], ['half', 'bring', true, 1])
  } finally { fs.linkSync = link; fs.unlinkSync = real }
  await w.rest(); assert.equal(row().apart.why, 'half')
  real(join(project, '.git/index.lock')); assert.equal(w.h.again(row().on), true); await w.until(() => w.hand().hand?.placed); await w.rest()
  assert.deepEqual([row(), merges(), fs.existsSync(stage)], [undefined, '1', false]); fs.statfsSync = room
})
// Stops the merge at that file, and keeps its lock from being taken away until the disk is well again.
const halve = file => {
  const real = fs.unlinkSync, link = fs.linkSync
  fs.linkSync = (a, b) => { if (String(b).endsWith('/' + file)) throw Object.assign(Error('first'), { code: 'EIO' }); return link(a, b) }
  fs.unlinkSync = f => { if (String(f).endsWith('index.lock')) throw Object.assign(Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); return real(f) }
  return () => { fs.linkSync = link; fs.unlinkSync = real }
}
test('halfway in with its step given out again, it is still said and can be tried, and is put right', async () => {
  for (const press of [true, false]) {
    const { w, project, copy, sha, put, row } = await ready_('half-again-' + press), lock = join(project, '.git/index.lock'), room = fs.statfsSync, free = room(project), well = halve('b.txt'); fs.statfsSync = () => free
    try {
      w.accept(); await w.until(row); w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(git(copy, 'rev-parse', 'HEAD'))]); await w.rest()
      assert.deepEqual([row().title, row().voyage, row().step, row().apart.why, row().press, fs.existsSync(lock)], ['Send the reminder', 'tides', 's1', 'half', 'bring', true])
      w.start(); await w.until(row); assert.equal(row().title, 'Send the reminder')
    } finally { well() }
    if (press) assert.equal(w.h.again(row().on), true); else { fs.statfsSync = () => ({ ...free, bavail: free.bavail + 2 ** 40 }) }
    await w.until(() => !row()); await w.rest(); fs.statfsSync = room
    assert.deepEqual([fs.existsSync(lock), put('b.txt'), git(project, 'status', '--porcelain', '--untracked-files=no')], [false, false, ''])
    assert.equal(w.h.again('half'), false)
  }
})
test('one put back from halfway is known never to have got there, with no history of the branch either', async () => {
  const { w, project, put, row } = await ready_('half-no-history'), well = halve('b.txt'); git(project, 'config', 'core.logAllRefUpdates', 'false'); fs.rmSync(join(project, '.git/logs'), { recursive: true })
  try { w.accept(); await w.until(row) } finally { well() }
  assert.equal(w.h.again(row().on), true); await w.until(() => put('b.txt')); await w.rest(); assert.equal(row(), undefined)
})
test('with two waiting, the one that is partly in is named, and the other waits for it', async () => {
  const { w, copy, project, make, put } = await ready_('half-of-two', [ONE, TWO]); await w.until(() => w.told('engineer').length > 1)
  git(copy, 'checkout', '-q', '--detach', 'main'); make('c.txt'); w.report('s2', 'tides', [refTo(git(copy, 'rev-parse', 'HEAD'))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'
  const well = halve('c.txt'), rows = () => w.h.asking().filter(a => a.kind === 'apart')
  try {
    w.accept('s2'); w.accept('s1'); await w.until(() => rows().length); await w.rest()
    assert.deepEqual([rows().map(a => [a.title, a.apart.why]), w.hand('s1').hand.state, w.hand('s1').hand.why, w.hand('s1').hand.of], [[['Add snooze', 'half']], 'under', 'half', ['“Add snooze”']])
    assert.match((await w.h.bring({ voyage: 'tides', step: 's1' })).wait, /“Add snooze” is only partly in/)
  } finally { well() }
  w.h.again(rows()[0].on); await w.until(() => put('b.txt') && put('c.txt')); await w.rest(); assert.deepEqual(rows(), [])
})
test('a project moved while a merge was halfway in is put right where it is now, and in a copy the row says what to take away', async () => {
  const { w, project, put, row } = await ready_('half-moved'), well = halve('b.txt'), moved = project + '-now'
  try { w.accept(); await w.until(row) } finally { well() }
  fs.renameSync(project, moved); fs.symlinkSync(moved, project); await w.rest(); if (row()) { assert.equal(row().apart.why, 'half'); w.h.again(row().on) } await w.until(() => put('b.txt') && w.hand().hand?.state !== 'coming'); await w.rest()
  assert.deepEqual([w.hand().hand.placed, row(), fs.existsSync(join(moved, '.git/index.lock'))], [true, undefined, false])
  const b = await ready_('half-copied'), end = halve('b.txt'), copy = b.project + '-copy', stage = join(b.project, '.git/marlotte-merge')
  try { b.w.accept(); await b.w.until(b.row) } finally { end() }
  fs.cpSync(b.project, copy, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true }); fs.renameSync(b.project, b.project + '-first'); fs.renameSync(copy, b.project)
  await b.w.until(() => b.row()?.apart.why === 'copied'); fs.rmSync(stage, { recursive: true })
  await b.w.until(() => b.row()?.apart.why === 'busy'); assert.equal(b.row().apart.on, '.git/index.lock')
  fs.rmSync(join(b.project, '.git/index.lock')); assert.equal(b.w.h.again(b.row().on), true); await b.w.until(() => b.put('b.txt'))
})
test('a press on one that is stuck halfway doesn’t let in work of a step the plan has dropped', async () => {
  const { w, copy, project, make, put, row } = await ready_('half-dropped', [ONE, TWO]), stage = join(project, '.git/marlotte-merge'), real = fs.unlinkSync, link = fs.linkSync
  await w.until(() => w.told('engineer').length > 1); make('c.txt'); w.report('s2', 'tides', [refTo(await keep(copy, project))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'
  fs.linkSync = (a, b) => { if (String(b).endsWith('/b.txt')) { real(join(stage, 'index')); throw Object.assign(Error('first'), { code: 'EIO' }) } return link(a, b) }
  fs.unlinkSync = f => { if (String(f).endsWith('index.lock')) throw Object.assign(Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }); return real(f) }
  try { w.accept('s1'); w.accept('s2'); await w.until(row); w.skip += 100_000; w.plan([{ ...ONE, status: 'done' }]); await w.until(() => w.h.dropped('tides').length) } finally { fs.linkSync = link; fs.unlinkSync = real }
  const rows = () => w.h.asking().filter(a => a.kind === 'apart')
  // One row for the project, whichever waits for it.
  assert.deepEqual([rows().map(a => a.apart.why), w.h.dropped('tides')[0].hand.why], [['half'], 'half'])
  real(join(project, '.git/index.lock')); w.skip += 100_000; assert.equal(w.h.again(rows()[0].on), true); await w.until(() => put('b.txt')); await w.rest(1500)
  assert.deepEqual([put('c.txt'), rows().map(a => [a.title, a.apart.why])], [false, [['Add snooze', 'dropped']]])
})
test('what only he can merge has the reason and the command, which puts it in', async () => {
  const { w, project, sha, row, put, merges } = await ready_('yours', [ONE], copy => fs.writeFileSync(join(copy, '.gitattributes'), '*.win eol=crlf\n'))
  w.accept(); await w.until(row); await w.rest()
  const { why, on, command, branch, bring } = row().apart
  assert.deepEqual([why, on, command, branch, bring, put('b.txt')], ['attributes', '.gitattributes', `git merge --no-ff ${sha.slice(0, 12)}`, 'main', undefined, false])
  git(project, ...command.split(' ').slice(1), '--no-edit'); await w.until(() => w.hand().hand?.placed); await w.rest()
  assert.deepEqual([row(), merges()], [undefined, '1'])
})
test('a hook of the project’s that runs after a merge isn’t run, and that is said', async () => {
  const { w, project } = await ready_('after'), ran = join(base, 'after-ran'); fs.writeFileSync(join(project, '.git/hooks/post-merge'), `#!/bin/sh\ntouch ${ran}\n`, { mode: 0o755 })
  w.accept(); await w.until(() => w.hand().hand?.placed); await w.rest()
  assert.deepEqual([w.hand().hand.skipped, fs.existsSync(ran)], ['.git/hooks/post-merge', false])
})
test('what he says while others go in counts, up to the moment each does', async () => {
  for (const how of ['nothing', 'reworded', 'left out']) {
    const { w, copy, project, make, put } = await ready_('meanwhile-' + how.replace(' ', '-'), [ONE, TWO]), at = join(project, '.git/first')
    await w.until(() => w.told('engineer').length > 1); make('c.txt')
    w.report('s2', 'tides', [refTo(await keep(copy, project))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'
    // The first one's hook says that it runs, so both are on the list by then, and waits until he has spoken.
    fs.writeFileSync(join(project, '.git/hooks/pre-merge-commit'), `#!/bin/sh\n[ -e '${at}' ] && exit 0\ntouch '${at}'\nwhile [ ! -e '${at}-said' ]; do sleep 0.05; done\n`, { mode: 0o755 })
    w.accept('s1'); const later = w.accept('s2'); await w.until(() => fs.existsSync(at))
    if (how === 'reworded') w.plan([{ ...ONE, status: 'done' }, { ...TWO, outcome: 'It snoozes twice.' }]); else if (how === 'left out') w.outs.add(later.key)
    fs.writeFileSync(at + '-said', '')
    await w.until(() => put('b.txt')); await w.rest(4000)
    assert.equal(put('c.txt'), how === 'nothing', how)
  }
})
