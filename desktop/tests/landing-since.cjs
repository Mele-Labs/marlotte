'use strict'
// node --test desktop/tests/landing-since.cjs. What a step says of accepted work once the owner goes on in the project:
// taken out, changed, squashed or moved. The other tests of it are in landing.cjs.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const { keep, reader, refTo } = require('../work.cjs')
const { repo, ready_, git, base, MATE, ONE, TWO } = require('./fixtures/handing-over.cjs')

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
test('he says it’s there after a squash: that is his word, and what comes next brings only its own', async () => {
  const { w, project, copy, make, put, row, merges } = await ready_('its-there', [ONE, { ...TWO, needs: ['s1'] }]); w.answers = 'refused'; w.accept(); await w.until(() => w.hand().hand?.placed)
  git(project, 'reset', '-q', '--soft', 'HEAD^1'); git(project, 'commit', '-qm', 'In one'); await w.until(row)
  const tip = git(project, 'rev-parse', 'HEAD'), about = () => w.h.bring({ voyage: 'tides', step: 's1' })
  assert.equal(w.h.act('there', 'another'), false); assert.equal(w.h.act('there', row().apart.there), true)
  await w.until(() => w.hand().hand?.state === 'there'); w.start(); await w.until(() => w.hand().hand?.state === 'there'); await w.rest()
  // The app still says only what Git does.
  assert.deepEqual([row(), w.hand().hand.placed, git(project, 'rev-parse', 'HEAD'), (await about()).in_the_project], [undefined, false, tip, 'unknown'])
  assert.match((await about()).owner_said, /The owner said it is in the project\./)
  // The crew takes it from the project, and isn't told to merge it.
  w.answers = 'ok'; await w.until(() => w.told('engineer').length > 1); const given = w.crew.engineer.thread.at(-1).text
  assert.match(given, /The owner says the accepted work on these is in the project already[^]*“Send the reminder”/); assert.doesNotMatch(given, /, the accepted work on “Send the reminder”/)
  // He takes its file out since. Work made on top of it doesn't bring that back.
  git(project, 'rm', '-q', 'b.txt'); git(project, 'commit', '-qm', 'Without it'); const before = git(project, 'rev-parse', 'HEAD'), count = Number(merges())
  make('c.txt'); w.mark('s2', 'running'); w.report('s2', 'tides', [refTo(await keep(copy, project))]); w.mark('s2', 'done'); w.crew.engineer.state = 'idle'; w.accept('s2')
  await w.until(() => w.hand('s2').hand?.placed); await w.rest(); w.start(); await w.until(() => w.hand().hand); await w.rest()
  assert.deepEqual([put('b.txt'), put('c.txt'), git(project, 'rev-parse', 'HEAD^1'), Number(merges()) - count, git(project, 'status', '--porcelain', '--untracked-files=no')], [false, true, before, 1, ''])
  assert.deepEqual([w.hand().hand.state, row(), (await about()).in_the_project], ['there', undefined, 'unknown'])
})
test('said to be there, it can still be put in, and Git’s own word that it was taken out stands above his', async () => {
  for (const then of ['bring', 'reset']) {
    const { w, project, put, row } = await ready_('there-' + then); w.accept(); await w.until(() => w.hand().hand?.placed)
    const start = git(project, 'rev-parse', 'HEAD^1'); git(project, 'reset', '-q', '--soft', 'HEAD^1'); git(project, 'commit', '-qm', 'In one'); await w.until(row)
    w.h.act('there', row().apart.there); await w.until(() => w.hand().hand?.state === 'there')
    if (then === 'bring') { assert.equal(w.h.again(w.hand().hand.bring), true); await w.until(() => w.hand().hand?.placed); assert.deepEqual([w.hand().hand.state, put('b.txt')], ['accepted', true]) }
    else { git(project, 'reset', '-q', '--hard', start); await w.until(() => w.hand().hand?.state === 'taken') }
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
