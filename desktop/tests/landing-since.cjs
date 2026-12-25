'use strict'
// node --test desktop/tests/landing-since.cjs. What a step says of accepted work once the owner goes on in the project:
// taken out, changed, squashed or moved. The other tests of it are in landing.cjs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const { keep, reader, refTo } = require('../work.cjs'), { log } = require('../merge.cjs')
const { repo, ready_, git, base, MATE, ONE, TWO } = require('./fixtures/handing-over.cjs')

test('once taken out it stays out, whatever he does to its files next, until its work is back', async () => {
  const { w, project } = await ready_('stays-out', [ONE], copy => { fs.writeFileSync(join(copy, 'a.txt'), 'one\nwork\n') }), state = () => w.hand().hand?.state, his = (text, m) => { fs.writeFileSync(join(project, 'a.txt'), text); git(project, 'commit', '-qam', m) }
  w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
  his('his\none\nwork\n', 'More'); await w.rest(); assert.equal(w.hand().hand.placed, true)
  // Undone with his own change beside it, so the files aren’t as they were before.
  git(project, 'revert', '--no-edit', '-m', '1', merge); await w.until(() => state() === 'taken')
  his('his next\n', 'Next'); await w.rest(); assert.equal(state(), 'taken')
  assert.equal((await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project, false)
  // Until the project was looked at, nothing is said of it.
  w.start(); assert.deepEqual([w.hand().hand, w.asks()], [undefined, []]); await w.until(() => w.hand().hand); assert.equal(state(), 'taken')
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); git(project, 'revert', '--no-edit', 'HEAD'); await w.until(() => w.hand().hand?.placed)
  his('again\n', 'Again'); w.start(); await w.until(() => w.hand().hand); await w.rest(); assert.equal(w.hand().hand.placed, true)
})
test('opened again after he took work out, the next step isn’t told to build on it, however soon it is given', async () => {
  for (const how of ['revert', 'reset']) {
    const { w, project } = await ready_('opened-out-' + how, [ONE, { ...TWO, needs: ['s1'] }])
    w.crew.engineer.known = false; w.accept(); await w.until(() => w.hand().hand?.placed)
    if (how === 'revert') git(project, 'revert', '--no-edit', '-m', '1', 'HEAD'); else git(project, 'reset', '-q', '--hard', 'HEAD^1')
    await w.until(() => w.hand().hand?.state === 'taken'); assert.equal(w.told('engineer').length, 1)
    // Given at the first moment, before the project was looked at.
    w.crew.engineer.known = true; w.start(); await w.until(() => w.told('engineer').length > 1)
    const said = w.crew.engineer.thread.at(-1).text
    assert.match(said, /left out of the project or taken out since\. Don’t build on it[^]*\n- “Send the reminder”/, how); assert.doesNotMatch(said, /the accepted work on “Send the reminder”/, how)
    await w.rest(); assert.equal(w.told('first-mate').some(t => t.includes('taken out since')), false, how)
  }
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
test('a revert that was reverted in turn takes nothing out, though his own edits stand in the same file', async () => {
  const { w, project } = await ready_('in-turn', [ONE], copy => fs.writeFileSync(join(copy, 'a.txt'), 'one\nwork\n')), a = join(project, 'a.txt'), before = line => { fs.writeFileSync(a, line + '\n' + fs.readFileSync(a, 'utf8')); git(project, 'commit', '-qam', line) }
  w.accept(); await w.until(() => w.hand().hand?.placed); const merge = git(project, 'rev-parse', 'HEAD')
  before('his'); git(project, 'revert', '--no-edit', '-m', '1', merge); await w.until(() => w.hand().hand?.state === 'taken')
  before('more'); git(project, 'revert', '--no-edit', 'HEAD^'); assert.equal(fs.readFileSync(a, 'utf8'), 'more\nhis\none\nwork\n')
  await w.until(() => w.hand().hand?.changed); assert.deepEqual([w.hand().hand.state, w.hand().hand.placed], ['accepted', true])
  git(project, 'revert', '--no-edit', 'HEAD'); await w.until(() => w.hand().hand?.state === 'taken')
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
    assert.deepEqual([row().apart.why, row().press, !!row().apart.bring, !!row().apart.leave, w.asks().length], ['rewritten', 'there', true, true, 1])
    assert.equal((await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project, 'unknown')
    assert.equal(says === 'bring' ? w.h.again(row().on) : w.h.leave(row().apart.leave), true)
    await w.until(() => says === 'bring' ? w.hand().hand?.placed : w.hand().hand?.state === 'left'); w.start(); await w.until(() => w.hand().hand); await w.rest()
    assert.deepEqual([row(), put('b.txt'), w.hand().hand.state], [undefined, true, says === 'bring' ? 'accepted' : 'left'])
    if (says === 'leave') assert.equal((await w.h.bring({ voyage: 'tides', step: 's1' })).in_the_project, 'unknown')
  }
})
// The owner's merge is gone from the history: in one commit of theirs, or dropped. They say the work is there.
const squash = p => { git(p, 'reset', '-q', '--soft', 'HEAD^1'); git(p, 'commit', '-qm', 'In one') }
const commit = (p, files, m = 'Mine') => { for (const [f, text] of Object.entries(files)) { fs.writeFileSync(join(p, f), text); git(p, 'add', f) } git(p, 'commit', '-qm', m) }
const drop = p => { git(p, 'reset', '-q', '--hard', 'HEAD^1'); commit(p, { 'z.txt': 'z\n' }) }
async function said(name, how, more, steps = [ONE, { ...TWO, needs: ['s1'] }]) {
  const r = await ready_(name, steps, more), { w, project, copy } = r
  w.answers = 'refused'; w.accept(); await w.until(() => w.hand().hand?.placed); how(project); await w.until(r.row)
  assert.equal(w.h.act('there', r.row().apart.there), true); await w.until(() => w.hand().hand?.state === 'there'); await w.rest(); w.answers = 'ok'
  // The next step's work, handed in and accepted. `before` is done in the copy first.
  const next = async (files, before = () => {}) => {
    await w.until(() => w.all.tides.some(x => x.kind === 'assignment' && x.body.step === 's2')); before(); commit(copy, files, 'Next')
    w.mark('s2', 'running'); w.report('s2', 'tides', [refTo(await keep(copy, project))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'; w.accept('s2')
  }
  return { ...r, next, about: (step = 's1') => w.h.bring({ voyage: 'tides', step }), text: f => r.put(f) && fs.readFileSync(join(project, f), 'utf8') }
}
const FIRST = ['“Send the reminder”']

test('he says it’s there after a squash: that ends the asking, and the next step goes in as any other', async () => {
  const { w, project, put, row, merges, next, about } = await said('its-there', squash), tip = git(project, 'rev-parse', 'HEAD')
  assert.equal(w.h.act('there', 'another'), false); w.start(); await w.until(() => w.hand().hand?.state === 'there'); await w.rest()
  // The app still says only what Git does.
  assert.deepEqual([row(), w.hand().hand.placed, git(project, 'rev-parse', 'HEAD'), (await about()).in_the_project], [undefined, false, tip, 'unknown'])
  assert.match((await about()).owner_said, /The owner said it is in the project\./)
  const count = Number(merges()); await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed); w.start(); await w.until(() => w.hand().hand?.placed && w.hand('s2').hand?.placed); await w.rest()
  // The squash had it all, so nothing more came in with it.
  assert.deepEqual([put('b.txt'), put('c.txt'), Number(merges()) - count, w.hand('s2').hand.also, row()], [true, true, 1, undefined, undefined])
  assert.equal((await about()).in_the_project, true)
})
test('after a wrong word the next step brings the earlier work along, and says so', async () => {
  const { w, project, put, next, about } = await said('wrong-word', drop); assert.equal(put('b.txt'), false)
  await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed); w.start(); await w.until(() => w.hand().hand?.placed && w.hand('s2').hand?.placed); await w.rest()
  assert.deepEqual([put('b.txt'), put('c.txt'), w.hand('s2').hand.also, w.hand().hand.also, (await about('s2')).also_put_in], [true, true, FIRST, undefined, FIRST])
  assert.equal(git(project, 'status', '--porcelain', '--untracked-files=no'), '')
})
test('a next step that uses the earlier work never goes in without it', async () => {
  const { w, put, next } = await said('uses-it', drop, copy => fs.writeFileSync(join(copy, 'helper.txt'), 'helper\n'))
  await next({ 'a.txt': 'one\nuses helper\n' }); await w.until(() => w.hand('s2').hand?.placed)
  assert.deepEqual([put('helper.txt'), put('b.txt'), w.hand('s2').hand.also], [true, true, FIRST])
})
test('work he took back himself after his squash doesn’t come back silently', async () => {
  for (const how of ['revert', 'remove']) {
    const { w, project, put, next } = await said('back-' + how, squash)
    if (how === 'revert') git(project, 'revert', '--no-edit', 'HEAD'); else { git(project, 'rm', '-q', 'b.txt'); git(project, 'commit', '-qm', 'Without it') }
    await w.rest(); assert.equal(put('b.txt'), false)
    await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed); assert.deepEqual([put('b.txt'), w.hand('s2').hand.also], [true, FIRST])
  }
})
test('his own change elsewhere in a file both steps have isn’t taken for the earlier work', async () => {
  const text = (top, end, middle = '5') => [top, 1, 2, 3, 4, middle, 6, 7, 8, 9, end, ''].join('\n')
  const { w, project, next, text: has } = await said('both-have', squash, copy => { commit(join(copy, '../../..'), { 'd.txt': text('top', 'end') }); git(copy, 'merge', '-q', 'main'); fs.writeFileSync(join(copy, 'd.txt'), text('work', 'end')) })
  commit(project, { 'd.txt': text('work', 'his end') }); await next({ 'd.txt': text('work', 'end', 'more') }); await w.until(() => w.hand('s2').hand?.placed)
  assert.deepEqual([has('d.txt'), w.hand('s2').hand.also], [text('work', 'his end', 'more'), undefined])
})
test('a clash settled in the crew’s copy goes in at the first round, with his word as without it', async () => {
  const { w, project, copy, next, text } = await said('settled', squash, c => fs.writeFileSync(join(c, 'a.txt'), 'one\nwork\n'))
  commit(project, { 'a.txt': 'one\nhis\n' }); await next({ 'a.txt': 'one\nwork more\n' }); await w.until(() => w.hand('s2').hand?.state === 'clash')
  try { git(copy, 'merge', '--no-edit', 'main') } catch { /* it clashes */ }
  commit(copy, { 'a.txt': 'one\nhis and work more\n' }, 'Settled')
  const g = w.put('tides', MATE, 'assignment', { step: 's2', holder: { role: 'engineer' } }); w.put('tides', 'agent:engineer@marlotte', 'handback', { assignment: g.id, outcome: 'Kept both' }, { refs: [refTo(await keep(copy, project))] }); await w.go(); w.accept('s2')
  await w.until(() => w.hand('s2').hand?.placed); assert.deepEqual([text('a.txt'), w.hand('s2').hand.also], ['one\nhis and work more\n', undefined])
})
test('said to be there, it can still be put in', async () => {
  const { w, put } = await said('there-bring', squash)
  assert.equal(w.h.again(w.hand().hand.bring), true); await w.until(() => w.hand().hand?.placed); assert.deepEqual([w.hand().hand.state, put('b.txt')], ['accepted', true])
})
test('Git’s own word that it was taken out ends his for good, and is itself worked out anew each time', async () => {
  const { w, project, about, row, put } = await said('there-reset', squash)
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); await w.until(() => w.hand().hand?.state === 'taken'); assert.ok(w.hand().hand.bring); assert.equal((await about()).in_the_project, false)
  // With more on top nobody can tell, so he is asked, and his old word doesn't answer it.
  commit(project, { 'z.txt': 'z\n' }); await w.until(row); w.start(); await w.until(row); assert.deepEqual([row().press, (await about()).in_the_project], ['there', 'unknown'])
  assert.equal(w.h.act('there', row().apart.there), true); await w.until(() => w.hand().hand?.state === 'there'); w.start(); await w.until(() => w.hand().hand?.state === 'there'); await w.rest(); assert.equal(put('b.txt'), false)
  // Set back before it once more, and put in again from there.
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); await w.until(() => w.hand().hand?.state === 'taken'); assert.equal(w.h.again(w.hand().hand.bring), true); await w.until(() => w.hand().hand?.placed); assert.equal(put('b.txt'), true)
})
test('work that is in the project isn’t said to be taken out once it is back, however that was looked at in between', async () => {
  // In two goes, without a word and after one. The branch as it was before the work, and then the work as a pull request brings it. Back at his own squash.
  for (const how of ['two goes', 'two goes, said', 'pulled', 'by mistake']) {
    const r = how === 'two goes' || how === 'pulled' ? await ready_('between ' + how, [ONE, { ...TWO, needs: ['s1'] }]) : await said('between ' + how, squash), { w, project, row, sha } = r, was = () => git(project, 'rev-parse', 'HEAD')
    if (!r.next) { w.answers = 'refused'; w.accept(); await w.until(() => w.hand().hand?.placed) }
    const his = was(); git(project, 'reset', '-q', how.startsWith('two') ? '--soft' : '--hard', 'HEAD^1'); await w.until(() => w.hand().hand?.state === 'taken')
    if (how.startsWith('two')) git(project, 'commit', '-qm', 'In one')
    else if (how === 'pulled') { git(project, 'merge', '-q', '--squash', sha); git(project, 'commit', '-qm', 'From the pull request') } else git(project, 'reset', '-q', '--hard', his)
    await w.until(row); w.start(); await w.until(row); await w.rest(); assert.deepEqual([row().apart.why, row().press, !!row().apart.bring, r.put('b.txt')], ['rewritten', 'there', true, true], how)
  }
})
test('the merge of a later step reverted takes nothing of the earlier one out that is still there, and where that is hard to tell he is asked', async () => {
  for (const edited of [false, true]) {
    const { w, project, copy, next, row, text, about } = await said('later-reverted-' + edited, squash, c => fs.writeFileSync(join(c, 'a.txt'), 'one\nwork\n'))
    await next({ 'a.txt': 'one\nwork more\n' }, () => git(copy, 'merge', '-q', '--no-edit', 'main')); await w.until(() => w.hand('s2').hand?.placed && w.hand().hand?.placed)
    if (edited) { git(project, 'revert', '--no-commit', '-m', '1', 'HEAD'); fs.writeFileSync(join(project, 'a.txt'), 'one\nhis\n'); git(project, 'commit', '-qam', `Back\n\nThis reverts commit ${git(project, 'rev-parse', 'HEAD')}.`) } else git(project, 'revert', '--no-edit', '-m', '1', 'HEAD')
    await w.until(() => w.hand('s2').hand?.state === 'taken'); await w.rest()
    if (!edited) { assert.deepEqual([w.hand().hand.state, w.hand().hand.placed, text('a.txt'), row()], ['accepted', true, 'one\nwork\n', undefined]); continue }
    // Its commit is in the history, so putting it in would do nothing. First mate can undo the revert.
    const gone = git(project, 'rev-parse', 'HEAD')
    assert.deepEqual([row().apart.why, row().press, row().apart.bring, !!row().apart.leave, row().apart.discuss], ['reverted', 'there', undefined, true, `The merge that brought “Send the reminder” into the project was reverted by commit ${gone.slice(0, 7)}. Is its work still there? If not, can you bring it back?`])
    assert.ok((await about()).reverted.includes(gone))
    assert.equal(w.h.act('there', row().apart.there), true); await w.until(() => w.hand().hand?.state === 'there'); commit(project, { 'z.txt': 'z\n' }); await w.rest(); assert.deepEqual([w.hand().hand.state, row()], ['there', undefined])
  }
})
test('put in again it is on its way until it is in, and he isn’t asked once more in between', async () => {
  for (const how of ['asked', 'there', 'taken']) {
    const { w, project } = await ready_('again-' + how, [ONE], undefined); w.accept(); await w.until(() => w.hand().hand?.placed)
    if (how === 'taken') git(project, 'reset', '-q', '--hard', 'HEAD^1'); else squash(project)
    await w.until(() => w.hand().hand?.state === (how === 'taken' ? 'taken' : 'apart'))
    if (how === 'there') { w.h.act('there', w.hand().hand.there); await w.until(() => w.hand().hand?.state === 'there') }
    const seen = new Set(), before = w.asks().length; assert.equal(w.h.again(w.hand().hand.bring), true)
    for (let i = 0; i < 20_000 && !w.hand().hand?.placed; i++) { seen.add([w.hand().hand?.state, w.asks().length].join()); await new Promise(done => setTimeout(done, 1)) }
    assert.equal(w.hand().hand.placed, true, how); assert.deepEqual([...seen], ['coming,0'], how + ', from ' + before)
  }
})
test('work that was reverted, or that nobody can tell of since a revert, holds back no step accepted after it', async () => {
  for (const asked of [false, true]) {
    const { w, project, copy, sha } = await ready_('reverted-next-' + asked, [ONE, { ...TWO, needs: ['s1'] }], c => fs.writeFileSync(join(c, 'a.txt'), 'one\nwork\n'))
    w.accept(); await w.until(() => w.hand().hand?.placed)
    // The merge that is said to be reverted is his own, which brought the same commit.
    if (asked) { git(project, 'reset', '-q', '--hard', 'HEAD^1'); git(project, 'merge', '-q', '--no-ff', '-m', 'His own', sha); await w.until(() => w.hand().hand?.placed) }
    git(project, 'revert', '--no-edit', '-m', '1', 'HEAD'); await w.until(() => w.hand().hand?.state === (asked ? 'apart' : 'taken')); assert.ok(w.hand().hand.discuss)
    await w.until(() => w.all.tides.some(x => x.kind === 'assignment' && x.body.step === 's2')); fs.writeFileSync(join(copy, 'c.txt'), 'c\n'); git(copy, 'add', 'c.txt'); git(copy, 'commit', '-qm', 's2')
    const second = await keep(copy, project); w.mark('s2', 'running'); w.report('s2', 'tides', [refTo(second)]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'; w.accept('s2')
    await w.until(() => w.hand('s2').hand?.placed); assert.equal(fs.existsSync(join(project, 'c.txt')), true); assert.equal(fs.existsSync(join(project, 'b.txt')), false)
  }
})
test('his word ends once Git has the work again, so it doesn’t answer for a later time', async () => {
  const { w, project, next } = await said('old-word', squash), first = git(project, 'rev-parse', 'HEAD^1')
  await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed && w.hand().hand?.placed)
  git(project, 'checkout', '-q', '-b', 'aside', first); commit(project, { 'z.txt': 'z\n' }); git(project, 'branch', '-f', 'main', 'aside'); git(project, 'checkout', '-q', 'main')
  await w.until(() => w.hand().hand?.state === 'apart' && w.hand('s2').hand?.state === 'apart'); assert.deepEqual([w.hand().hand.why, w.hand('s2').hand.why], ['rewritten', 'rewritten'])
})
test('set back while the app was closed, the next step brings the work again and says so', async () => {
  const { w, project, next, put } = await said('closed', squash); w.h = { look() {}, asking: () => [], steps: () => [] }
  git(project, 'reset', '-q', '--hard', 'HEAD^1'); commit(project, { 'z.txt': 'z\n' }); w.start()
  await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed); assert.deepEqual([put('b.txt'), w.hand('s2').hand.also], [true, FIRST])
})
test('a squash that left part of the work out: the next step brings that part, and says so, also after a restart', async () => {
  const { w, next, put } = await said('part', p => { git(p, 'reset', '-q', '--soft', 'HEAD^1'); git(p, 'rm', '-qf', 'b.txt'); git(p, 'commit', '-qm', 'Part') }, copy => fs.writeFileSync(join(copy, 'd.txt'), 'd\n'))
  await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed); w.start(); await w.until(() => w.hand('s2').hand?.placed); assert.deepEqual([put('b.txt'), w.hand('s2').hand.also], [true, FIRST])
})
test('a line of the merges cut short spoils none after it', () => {
  const folder = fs.mkdtempSync(join(base, 'log-')), files = require('../private-files.cjs'), { append } = files, one = log(folder); one.goes('v', 'main')
  files.append = (to, row) => { fs.appendFileSync(to, JSON.stringify(row).slice(0, 15)); throw Error('no space left') }
  try { assert.throws(() => one.making('k', 't1', 'c1')) } finally { files.append = append }
  assert.equal(one.made('k'), undefined); one.making('k', 't2', 'c2'); one.done('k', 't2', 'in')
  const two = log(folder); assert.deepEqual([two.on('v'), two.made('k').commit, two.came('k').how], ['main', 'c2', 'in'])
})
test('brought along by the next step, it is out once a revert names it', async () => {
  const { w, project, sha, put, next } = await said('reverted-by-name', squash); await next({ 'c.txt': 'c\n' }); await w.until(() => w.hand('s2').hand?.placed && w.hand().hand?.placed)
  git(project, 'revert', '--no-edit', '-m', '1', sha); await w.until(() => w.hand().hand?.state === 'taken'); await w.rest()
  assert.deepEqual([put('b.txt'), put('c.txt'), w.hand('s2').hand.placed], [false, true, true])
})
test('his word that can’t be written down doesn’t count, and can be given again', async () => {
  const { w, project, row } = await ready_('not-kept'); w.accept(); await w.until(() => w.hand().hand?.placed); squash(project); await w.until(row)
  w.full = true; assert.equal(w.h.act('there', row().apart.there), false); await w.rest(); assert.equal(row().press, 'there')
  w.full = false; assert.equal(w.h.act('there', row().apart.there), true); await w.until(() => w.hand().hand?.state === 'there')
  // Lost since, he is asked again.
  w.theres.clear(); w.start(); await w.until(row); assert.equal(row().press, 'there')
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
