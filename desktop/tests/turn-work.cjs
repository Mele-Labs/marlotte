'use strict'
// node --test desktop/tests/turn-work.cjs
// What a long turn is told as (workspace/components/turn-work.ts): everything counted once, and what matters said beside it.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path')
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'turn-work-test-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/turn-work.ts'], { cwd: path.resolve(__dirname, '../..'), stdio: 'inherit' })
const { among, groups, failures, spells, spellHTML, nowOf, saidOf, didHTML } = require(path.join(out, 'components/turn-work.js')), { toolLine, ownItemHTML } = require(path.join(out, 'components/own-session.js')), { briefly, differing, plainly, script } = require(path.join(out, 'components/commands.js'))

let n = 0
const at = s => new Date(Date.parse('2026-12-20T10:00:00Z') + s * 1000).toISOString()
const tool = (name, input = {}, more) => ({ kind: 'tool', id: 't' + ++n, use: 'u' + n, at: at(n), name, input, output: 'ok', ...more })
const you = (id, s, more) => ({ kind: 'you', id, at: at(s), text: 'Words', ...more }), idle = { state: 'idle' }, busy = { state: 'working' }
const words = all => groups(all).map(g => g.words), ran = (command, more) => tool('Bash', { command }, more), bad = { error: true, output: 'no' }

test('the groups have every action once, and say what failed and what was not allowed', () => {
  const all = [...Array.from({ length: 41 }, (_, i) => tool('Read', { file_path: '/w/' + i })), tool('Grep', { pattern: 'x' }), tool('Glob', { pattern: 'y' }), ran('one'), ran('two', bad), ran('three', { ask: { state: 'denied' }, ...bad }),
    tool('Edit', { file_path: '/w/a' }), tool('Edit', { file_path: '/w/a' }), tool('Write', { file_path: '/w/b' }), tool('Edit', { file_path: '/w/c' }, bad), tool('mcp__marlotte__page_save', { page: 'p' }), tool('mcp__marlotte__voyage_plan', { voyage: 'v' }), tool('mcp__his__thing'), tool('AskUserQuestion')]
  assert.deepEqual(words(all), ['Read 41 files', 'Searched 2 times', 'Ran 2 commands, 1 failed, 1 not allowed', 'Changed 2 files, 3 times, 1 change failed', 'Changed 1 Page', 'Updated Voyages 1 time', 'Asked you once', 'Used other tools 1 time'])
  assert.equal(groups(all).reduce((sum, g) => sum + g.all.length, 0), all.length)
  assert.deepEqual(words([ran('one', { exit: 1 })]), ['Ran 1 command, 1 failed'])
  assert.deepEqual(words([ran('one', { ask: { state: 'denied' } })]), ['1 not allowed'])
  assert.deepEqual(words([tool('Edit', { file_path: '/w/a' }, bad)]), ['1 change failed'])
})

test('a failure is said unless the same thing worked later', () => {
  const left = all => failures(all).map(i => i.input.command ?? i.input.file_path)
  assert.deepEqual(left([ran('make x', bad), ran('make y'), ran('make x')]), [])
  assert.deepEqual(left([ran('make x'), ran('make x', bad)]), ['make x'])
  assert.deepEqual(left([ran('make x', bad), ran('make x', bad)]), ['make x'])
  assert.deepEqual(left([ran('npm test -- a', bad), ran('npm test')]), [], 'the tests, by another command')
  assert.deepEqual(left([ran('make x', bad), ran('make y')]), ['make x'])
  assert.deepEqual(left([tool('Edit', { file_path: 'a' }, bad), tool('Edit', { file_path: 'b' })]), ['a'])
  assert.deepEqual(left([ran('make x', { ask: { state: 'denied' }, ...bad })]), [], 'one he said no to didn’t fail')
  assert.deepEqual(left([ran('make x', bad), ran('make x', { running: true, output: undefined })]), ['make x'], 'one still running has fixed nothing')
  assert.deepEqual(left([tool('Read', { file_path: 'gone' }, bad)]), [], 'looking for what isn’t there')
})

test('a command has plain words only where it can be nothing else', () => {
  for (const c of ['npm test', 'cargo test -p engine', 'cd /w && pnpm run test', "node --test 'a;b.cjs'"]) assert.equal(plainly(c)?.[2], 'the tests', c)
  for (const c of ['npm test; rm -rf x', 'npm test && git push', 'npm test | tail', 'npm test $(x)', 'npm test "$(x)"', 'npm test > a', 'npm test\nrm x', 'npm testing', 'echo npm test', 'cd $(x) && npm test', 'npm test & x']) assert.equal(plainly(c), undefined, c)
  const line = (c, more) => { const l = toolLine(ran(c, more), {}); return [l.verb, l.subject, !!l.code] }
  assert.deepEqual(line('npm test'), ['Ran', 'the tests', false])
  assert.deepEqual(line('git commit -m x', bad), ['Committing', '', false], 'failed, it isn’t said to be done')
  assert.deepEqual(line('make x\nmake y'), ['Ran', 'make x', true])
  assert.deepEqual([toolLine(tool('Bash', { command: 'x'.repeat(700), description: 'Check the tiles' }), {})].map(l => [l.verb, l.subject, !!l.code]), [['', 'Check the tiles', false]])
})

test('a long command goes by its first part, and what is on now by words alone', () => {
  const long = "node tools/measure.cjs --tiles 'x' " + '--check a/b.json '.repeat(40), page = { ...idle, folder: '/w' }
  assert.equal(briefly(long), 'node tools/measure.cjs…'); assert.equal(briefly('make x | tail'), 'make x | tail')
  assert.equal(briefly('y'.repeat(700)), 'y'.repeat(80) + '…'); assert.equal(briefly('cat a | ' + 'z'.repeat(90)), 'cat a…')
  assert.equal(nowOf(ran(long, { running: true }), page), 'Running a command'); assert.equal(nowOf(ran('npm test', { running: true }), page), 'Running the tests')
  assert.equal(nowOf(tool('Bash', { command: long, description: 'Measure the tiles' }, { running: true }), page), 'Measure the tiles')
  assert.ok(didHTML([saidOf(ran(long), page)], 1).includes('--check a/b.json'), 'all of it when pointed at')
})

test('a program written on the spot is called a script, and commands called the same are told apart', () => {
  for (const [c, said] of [["python3 - <<'PY'\nprint(1)\nPY", 'a Python script'], ['python3 -u -c "x"', 'a Python script'], ['node -e 1', 'a Node script'], ['for i in 1 2; do x; done', 'a shell script'],
    ["cd /w && S=/a; export P=$HOME/x:$P; python3 - <<'PY'\n1\nPY", 'a Python script'], ['python3 tools/a.py', undefined], ['python3 -m pytest', undefined], ['node --test a.cjs', undefined], ['sh run.sh', undefined]]) assert.equal(script(c), said, c)
  assert.equal(briefly('cd /w && A=1 make x'), 'make x'); assert.equal(briefly("bash -lc 'npm run lint'"), 'npm run lint'); assert.equal(briefly('cd /w'), 'cd /w')
  const line = i => { const l = toolLine(i, {}); return [l.verb, l.subject, !!l.code] }
  assert.deepEqual(line(ran("python3 - <<'PY'\nprint(1)\nPY", bad)), ['Ran', 'a Python script', false])
  assert.equal(nowOf(ran("python3 - <<'PY'\n1\nPY", { running: true }), {}), 'Running a Python script')
  const long = "node tools/measure.cjs --every 'tile' " + '--check a/b.json '.repeat(40), all = among([ran(long + 'one'), ran(long + 'two'), ran("python3 - <<'PY'\nimport os\nfirst()\nPY"), ran("python3 - <<'PY'\nimport os\nsecond()\nPY"), ran('make x')])
  assert.deepEqual(all.map(i => line(i).slice(0, 2).join(' ')), ['Ran measure.cjs … one', 'Ran measure.cjs … two', 'Python script: first()', 'Python script: second()', 'Ran make x'])
  assert.deepEqual([...differing([long + 'a/tiles.one(1)', long + 'a/tiles.one(2)']).values()], ['one(1)', 'one(2)'], 'from the start of the name')
  assert.equal(differing([long, long]).size, 0, 'the same command twice differs in nothing')
})

test('in a list what failed stands first and is said once, and one that worked later says so', () => {
  const py = "python3 - <<'PY'\n", all = [ran('a'), ran('b', bad), ran('c', bad), ran('d'), ran('b'), ran(py + 'one()', bad), ran(py + 'two()')]
  assert.deepEqual(among(all).map(i => !!i.later), [false, true, false, false, false, false, false], 'another script that worked puts nothing right')
  assert.equal(among([ran('b', bad), ran('b', { error: true, exit: 1 })]).some(i => i.later), false)
  const draw = { open: () => true, item: i => `<li data-id="${i.id}">${i.later ? 'later' : ''}</li>` }, [s] = spells([you('a', 0), ...all], idle), html = spellHTML(s, {}, draw)
  assert.match(html, /<p>3 failed<\/p>/)
  assert.deepEqual([...html.matchAll(/<li data-id="(t\d+)"/g)].map(m => m[1]), [all[1], all[2], all[5], all[0], all[3], all[4], all[6]].map(i => i.id))
  assert.ok(!spellHTML({ ...s, tools: [ran('b', bad)] }, {}, draw).includes('1 failed</p>'), 'with nothing else there it needs no name')
  const words = more => ownItemHTML(ran('b', { ...bad, ...more }), { ...idle, title: 'First mate' })
  assert.match(words(), /<small>Failed</); assert.match(words({ later: true }), /<small>Worked later</)
})

test('a stretch ends with his next message, or with the turn, and three things are what it takes', () => {
  const three = () => [ran('a'), ran('b'), ran('c')], role = more => ({ kind: 'role', id: 'r' + ++n, at: at(n), text: 'Done', ...more })
  const one = [you('a', 1), ...three(), role({ ends: true })]
  assert.deepEqual(spells(one, idle).map(s => [s.id, s.tools.length, s.on]), [['work:a', 3, false]])
  assert.deepEqual(spells([you('a', 1), ran('a'), ran('b')], busy), [])
  assert.deepEqual(spells([...one, you('q', 90, { queued: true }), ...three()], busy).map(s => s.on), [false, true], 'one that waits ends nothing, and what it began by itself is apart')
  assert.deepEqual(spells(one, busy).map(s => s.on), [false], 'nothing is at work on a turn that ended')
  assert.deepEqual(spells([you('a', 1), ...three(), you('b', 50), ...three()], busy).map(s => [s.id, s.on]), [['work:a', false], ['work:b', true]])
  const card = ran('d'), asks = ran('e', { ask: { state: 'waiting' }, output: undefined }), [s] = spells([you('a', 1), ...three(), card, asks, tool('Read', {}, { parent: 'u1' })], { state: 'waiting' }, new Set([card.id]))
  assert.deepEqual([s.tools.length, s.folded.has(card.id), s.folded.has(asks.id)], [5, false, false], 'a card and what asks stay, and are counted')
})

test('working, it has the same lines at 3 and at 300, and then it is one', () => {
  const draw = open => ({ open: id => open.includes(id), item: i => ownItemHTML(i, { ...idle, title: 'First mate' }, open.includes(i.id)) })
  const long = Array.from({ length: 300 }, (_, i) => ran(`step ${i} ` + 'y'.repeat(700), i % 50 ? {} : bad)), tags = html => html.replace(/title="[^"]*"/g, '').replace(/>[^<]+/g, '>')
  const live = k => spellHTML(spells([you('a', 0), ...long.slice(1, k + 1)], busy)[0], {}, draw([]), 'Reading')
  assert.equal(tags(live(3)), tags(live(299)))
  assert.match(live(299), />299 actions</); assert.match(live(3), />3 actions</)
  const [s] = spells([you('a', 0), ...long, { kind: 'event', id: 'z', at: at(100000), event: 'cut' }], idle), done = spellHTML(s, {}, draw([]))
  assert.match(done, /Stopped after 27:46:40 · 300 actions/)
  assert.equal(done.match(/data-own-item="tool"/g).length, 3); assert.match(done, />3 more failed</)
  assert.ok(!done.includes('data-work-list'), 'nothing is drawn until it is opened')
  const opened = spellHTML(s, {}, draw([s.id, s.id + '/run']))
  assert.equal(opened.match(/data-own-item="tool"/g).length, 300); assert.match(opened, /Ran 300 commands, 6 failed/); assert.ok(!opened.includes('data-work-failed'))
  assert.ok(!spellHTML({ ...s, tools: [ran('<img src=x>', bad)] }, {}, draw([])).includes('<img'))
})

test('thousands of characters stay behind one more press', () => {
  const html = more => ownItemHTML(ran('make x', more), { ...idle, title: 'First mate' }, true)
  assert.match(html({ output: 'z'.repeat(18204) }), /Show all 18,204 characters/); assert.ok(!html({ output: 'z'.repeat(1900) }).includes('Show all'))
})
