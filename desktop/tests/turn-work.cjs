'use strict'
// node --test desktop/tests/turn-work.cjs
// What a long turn is told as (workspace/components/turn-work.ts): everything counted once, and what matters said beside it.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path')
const out = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'turn-work-test-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/components/turn-work.ts', 'workspace/components/ship-card.ts'], { cwd: path.resolve(__dirname, '../..'), stdio: 'inherit' })
const { among, contents, failures, seems, spells, stretches, nowOf, saidOf, didHTML } = require(path.join(out, 'components/turn-work.js')), { toolLine, ownItemHTML } = require(path.join(out, 'components/own-session.js')), { crewHTML, crewOf, doneHTML, fitOf, groupsOf, liveHTML, partHTML, QUIET, rowHTML } = require(path.join(out, 'components/ship-card.js')), { actionOf, plain, saysHTML, stateOf, kindOf } = require(path.join(out, 'components/actions.js')), { briefly, differing, plainly, script } = require(path.join(out, 'components/commands.js'))

let n = 0
const at = s => new Date(Date.parse('2026-12-20T10:00:00Z') + s * 1000).toISOString()
const { seen } = require('../agents/index.cjs').first, given = i => ({ ...i, action: i.action ?? seen(i) })
const tool = (name, input = {}, more) => given({ kind: 'tool', id: 't' + ++n, use: 'u' + n, at: at(n), name, input, output: 'ok', ...more })
const you = (id, s, more) => ({ kind: 'you', id, at: at(s), text: 'Words', ...more }), idle = { state: 'idle' }, busy = { state: 'working' }
const text = html => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ \./g, '.').trim(), ran = (command, more) => tool('Bash', { command }, more), bad = { error: true, output: 'no' }

// Another agent's: an action, and no name of a tool (docs/design/tool-calls/README.md).
const does = (action, more) => tool('', {}, { action, ...more })
const drawn = (open = [], inner = () => []) => ({ page: { folder: '/w' }, open: id => open.includes(id), inner, called: () => undefined })

test('what was done is counted by the thing it was done to, and never what didn’t happen', () => {
  const all = [...Array.from({ length: 41 }, (_, i) => tool('Read', { file_path: '/w/' + i })), tool('Grep', { pattern: 'x' }), tool('Glob', { pattern: 'y' }), ran('one'), ran('two', bad), ran('three', { ask: { state: 'denied' }, ...bad }),
    tool('Edit', { file_path: '/w/a' }), tool('Edit', { file_path: '/w/a' }), tool('Write', { file_path: '/w/b' }), tool('Edit', { file_path: '/w/c' }, bad), tool('mcp__marlotte__page_save', { page: 'p' }), tool('mcp__marlotte__voyage_plan', { voyage: 'v' }), tool('mcp__his__thing'), tool('AskUserQuestion')]
  assert.equal(contents(all, 9), 'Changed 2 files, changed 1 Page, updated Voyages once, ran 2 commands, read 41 files, searched twice, asked you once, used another tool')
  assert.equal(contents([ran('one', { exit: 1 })], 3), 'Ran 1 command')
  assert.equal(contents([ran('one', { ask: { state: 'denied' } })], 3), 'Wanted to do something')
  assert.equal(contents([tool('Edit', { file_path: '/w/a' }, bad)], 3), 'Tried to change something')
})

test('any agent’s actions are told in the same words as Claude Code’s', () => {
  const same = [[tool('Read', { file_path: '/w/a.ts' }), { kind: 'read', paths: ['/w/a.ts'] }], [tool('Grep', { pattern: 'x' }), { kind: 'search', words: 'x' }], [ran('make x'), { kind: 'run', command: 'make x' }], [tool('Bash', { command: 'make x', description: 'Make it' }), { kind: 'run', command: 'make x', about: 'Make it' }],
    [tool('Edit', { file_path: '/w/a.ts' }), { kind: 'edit', files: [{ path: '/w/a.ts', change: 'update' }] }], [tool('WebSearch', { query: 'q' }), { kind: 'web', query: 'q' }], [tool('Agent', { prompt: 'Look about\nmore' }), { kind: 'helper', asked: 'Look about\nmore' }],
    [tool('mcp__his__thing'), { kind: 'server', server: 'his', tool: 'thing' }], [tool('mcp__marlotte__pages'), { kind: 'ours', tool: 'pages' }], [tool('Skill', { skill: 's' }), { kind: 'skill', name: 's' }]]
  for (const [a, action] of same) for (const more of [{}, { running: true, output: undefined }, bad]) assert.equal(saysHTML(does(action, more), { folder: '/w' }), saysHTML({ ...a, ...more }, { folder: '/w' }), action.kind)
  const says = (action, more) => plain(saysHTML(does(action, more), { folder: '/w' })), files = [{ path: '/w/a', change: 'update', diff: '+a' }, { path: '/w/b', change: 'add', diff: '+b' }]
  assert.equal(says({ kind: 'edit', files }), 'Edited 2 files'); assert.equal(contents([does({ kind: 'edit', files })], 3), 'Changed 2 files')
  assert.equal(says({ kind: 'edit', files: [{ path: '/w/a', change: 'delete' }] }), 'Deleted a')
  assert.equal(says({ kind: 'web' }), 'Opened a web page', 'one that gives no address'); assert.equal(says({ kind: 'helper', asked: 'Look' }, { running: true }), 'Helper: Look')
  assert.deepEqual([stateOf(does({ kind: 'run', command: 'x', declined: true })), says({ kind: 'run', command: 'x', declined: true })], ['refused', 'Wanted to: x'])
  assert.equal(says({ kind: 'run', command: 'npm run dev' }, { begun: true }), 'Started: npm run dev', 'left running, it hasn’t finished')
  assert.ok(!saysHTML(does({ kind: 'run', command: '<img src=x>' }), {}).includes('<img')); assert.equal(kindOf(does({ kind: 'other', name: 'constructor' })), 'other'); assert.equal(kindOf(does({ kind: 'ours', tool: 'constructor' })), 'other')
  assert.equal(actionOf(tool('Novel')).name, 'Novel')
})

test('a failure is said unless the same thing worked later', () => {
  const left = all => failures(among(all)).map(i => i.input.command ?? i.input.file_path)
  assert.deepEqual(left([ran('make x', bad), ran('make y'), ran('make x')]), [])
  assert.deepEqual(left([ran('make x'), ran('make x', bad)]), ['make x'])
  assert.deepEqual(left([ran('make x', bad), ran('make x', bad)]), ['make x', 'make x'], 'each can be gone to')
  assert.deepEqual(left([ran('npm test -- a', bad), ran('npm test')]), [], 'the tests, by another command')
  assert.deepEqual(left([ran('make x', bad), ran('make y')]), ['make x'])
  assert.deepEqual(left([tool('Edit', { file_path: 'a' }, bad), tool('Edit', { file_path: 'b' })]), ['a'])
  assert.deepEqual(left([ran('make x', { ask: { state: 'denied' }, ...bad })]), [], 'one he said no to didn’t fail')
  assert.deepEqual(left([ran('make x', bad), ran('make x', { running: true, output: undefined })]), ['make x'], 'one still running has fixed nothing')
  assert.deepEqual(left([tool('Read', { file_path: 'gone' }, bad)]), [], 'looking for what isn’t there')
  assert.deepEqual(among([ran('make x', bad), ran('make x'), tool('Read', { file_path: 'gone' }, bad)]).map(i => seems(i)), ['mended', 'ok', 'shut'])
  assert.deepEqual(among([does({ kind: 'run', command: 'x' }, bad), does({ kind: 'run', command: 'x' })]).map(i => seems(i)), ['mended', 'ok'], 'whichever agent it was')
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

test('among the others, one that worked later says so and another script puts nothing right', () => {
  const py = "python3 - <<'PY'\n", all = [ran('a'), ran('b', bad), ran('c', bad), ran('d'), ran('b'), ran(py + 'one()', bad), ran(py + 'two()')]
  assert.deepEqual(among(all).map(i => !!i.later), [false, true, false, false, false, false, false])
  assert.equal(among([ran('b', bad), ran('b', { error: true, exit: 1 })]).some(i => i.later), false)
  const [s] = spells([you('a', 0), ...all], idle), its = among(all), key = groupsOf(s, its)[0].key, html = doneHTML(s, its, drawn([s.id, key]))
  assert.match(text(html), /^7 actions, \d+:\d\d 2 failed /)
  assert.deepEqual([...html.matchAll(/data-id="[^"]*\/(t\d+)"/g)].map(m => m[1]), all.map(i => i.id), 'in the order they were done, each once')
  assert.match(text(html), /b Failed, then worked/); assert.match(text(html), /c Didn’t work/)
})

test('short words head the work right after them, and anything else stays a message', () => {
  const role = (words, more) => ({ kind: 'role', id: 'r' + ++n, at: at(n), text: words, ...more }), three = () => [ran('a'), ran('b'), ran('c')]
  const headed = (words, next = three(), more) => spells([you('a', 0), role(words, more), ...next], idle)[0].parts[0]?.said?.text
  assert.equal(headed('Now the tests.'), 'Now the tests.')
  for (const w of ['x'.repeat(61), 'One.\n\nTwo.', '- a list', '1. a list', '[a](b)', '# A name', '> said', '```x```']) assert.equal(headed(w), undefined, w)
  assert.equal(headed('Now.', three(), { ends: true }), undefined); assert.equal(headed('Now.', [role('Then this.'), ...three()]), 'Then this.', 'the last before it')
  assert.equal(headed('Look at this.', [tool('mcp__marlotte__voyage_report', {}), ...three()]), undefined, 'a card comes next')
  const long = role('What I found is longer than a heading, so it stays where it was said, whole.'), first = role('Looking.'), all = [you('a', 0), first, ...three(), long, ...three(), role('Now one more.'), ran('d'), role('Done.', { ends: true })], [s] = spells(all, idle)
  assert.deepEqual(s.parts.map(p => [p.said?.text, p.tools.length, p.few]), [['Looking.', 3, false], [undefined, 3, false], ['Now one more.', 1, false]])
  assert.ok(s.folded.has(first.id) && !s.folded.has(long.id)); assert.equal(s.tools.length, s.parts.reduce((k, p) => k + p.tools.length, 0))
  assert.match(text(partHTML(s.parts[0], s.parts[0].fold, drawn(), false)), /^Looking\. Ran 3 commands/)
  const id = s.parts[1].id; assert.equal(spells([...all.slice(0, 7), ran('more'), ...all.slice(7)], idle)[0].parts[1].id, id, 'the same one however much is added')
  const [few] = spells([you('a', 0), ...three(), long, ran('d'), role('Done, and all of it works as it did before you asked me about it.', { ends: true })], idle); assert.ok(few.parts[1].few && !few.folded.has(few.parts[1].tools[0].id), 'one under a message stays itself')
  const [one] = spells([you('a', 0), ...three(), role('Done.', { ends: true })], idle); assert.equal(one.parts[0].host, undefined, 'with no words to part it by, one line says all of it')
})

test('a long part without words is parted where something happened', () => {
  const read = more => tool('Read', { file_path: '/w/' + n }, more), edit = () => tool('Edit', { file_path: '/w/a' })
  assert.deepEqual(stretches([read(), read(), edit(), edit(), ran('x', bad), read()]).map(g => g.length), [2, 3, 1])
  assert.deepEqual(stretches(Array.from({ length: 60 }, () => read())).map(g => g.length), [25, 25, 10])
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
  const long = Array.from({ length: 300 }, (_, i) => ran(`step ${i} ` + 'y'.repeat(700), i % 50 ? {} : bad)), tags = html => html.replace(/ (title|data-work-go|aria-label)="[^"]*"/g, '').replace(/>[^<]+/g, '>')
  const live = k => { const [s] = spells([you('a', 0), ...long.slice(1, k + 1)], busy); return liveHTML(s, among(s.tools), drawn(), { now: Date.parse(at(n)) }).replace(/<button[^>]*data-work-bad.*?<\/button>/, '') }
  assert.equal(tags(live(3)), tags(live(299)))
  assert.match(live(299), />299 actions</); assert.match(live(3), />3 actions</)
  const [s] = spells([you('a', 0), ...long, { kind: 'event', id: 'z', at: at(100000), event: 'cut' }], idle), done = doneHTML(s, among(s.tools), drawn())
  assert.match(text(done), /^Stopped\. 300 actions, 27:46:40 6 failed$/)
  assert.ok(!done.includes('data-work-list'), 'nothing is drawn until it is opened')
  const keys = groupsOf(s, among(s.tools)).map(g => g.key), opened = doneHTML(s, among(s.tools), drawn([s.id, ...keys]))
  assert.equal(opened.match(/data-own-item="tool"/g).length, 300)
  assert.ok(!doneHTML({ ...s, tools: [ran('<img src=x>', bad)] }, [ran('<img src=x>', bad)], drawn([s.id])).includes('<img'))
})

test('it says what is so, and when nothing is known any more it says that', () => {
  const a = [ran('a'), ran('b')], on = ran('make x', { running: true, output: undefined }), t0 = Date.parse(on.at), now = (its, l, page = busy) => { const [s] = spells([you('a', 0), ...its], page); return text(liveHTML(s, among(s.tools), drawn(), { now: t0, ...l })) }
  assert.match(now([...a, on], { now: t0 + 48_000 }), /make x Running, 48 s 3 actions$/)
  assert.match(now([...a, on], { now: t0 + QUIET }), /make x Still running, 5 min\. Nothing new since /)
  assert.match(now([...a, on], { now: t0 + QUIET, heard: new Date(t0 + QUIET - 1000).toISOString() }), /make x Running, 5 min 3/, 'the session has said something since')
  const over = [...a, { ...on, running: undefined, output: 'ok', ended: on.at }]
  assert.match(now(over, { now: t0 + 9_000 }), /make x Finished 3/); assert.match(now(over, { now: t0 + 180_000 }), /make x Finished\. Thinking, 3 min 3/)
  assert.match(now([...a, { ...over[2], ...bad }], { now: t0 + 20_000 }), /make x Didn’t work\. Thinking, 20 s 3 actions 1 failed$/)
  assert.match(now([...a, { ...on, running: undefined, ask: { state: 'waiting' } }], {}, { state: 'waiting' }), /make x Waiting on you/)
  assert.match(now([...a, on], { stopping: true }), /Stopping/)
})

test('nothing a hook let through, or that half worked, is said to have been done', () => {
  const line = more => text(rowHTML(ran('git push', more), 'x', drawn()))
  assert.match(line({ ask: { state: 'hooked' }, did: 'unsure' }), /^May have run: git push A hook allowed it/)
  assert.match(line({ ...bad, did: 'unsure' }), /^May have run: git push Didn’t work/)
  assert.match(line({ ask: { state: 'waiting' }, output: undefined, running: true }), /^Wants to: git push Waiting on you/)
  // One with no kind of its own too.
  const other = more => text(rowHTML({ ...ran('x', more), action: undefined, name: 'mcp__tracker__create_issue', input: {} }, 'x', drawn()))
  assert.match(other({ ask: { state: 'waiting' }, output: undefined, running: true }), /^Wants to use tracker · create issue Waiting on you/)
  assert.match(other({ output: undefined, running: true }), /^Using tracker · create issue/)
  assert.match(line({ ...bad, did: 'no' }), /^Wanted to: git push Didn’t go ahead/)
})

test('its helpers stand on one row, whoever needs the owner first', () => {
  const start = i => does({ kind: 'helper', asked: 'Job ' + i }, { running: true, output: undefined }), all = [1, 2, 3, 4, 5].map(start), by = new Map([[all[3], [ran('x', bad)]], [all[4], [ran('y', { ask: { state: 'waiting' }, output: undefined })]]]), [s] = spells([you('a', 0), ...all], busy)
  const l = { now: Date.parse(at(n)) + 1000 }, crew = crewOf(s, all, drawn([], i => by.get(all.find(x => x.id === i.id)) ?? []), l)
  assert.deepEqual(crew.map(h => plain(h.does)), ['Job 5', 'Job 4', 'Job 1', 'Job 2', 'Job 3'])
  assert.match(text(crewHTML(crew, { room: 1, tight: false, wide: true }, l.now)), /^Job 5 Waiting on you, 1 s 4 more, 1 failed$/)
  assert.match(text(crewHTML(crew, { room: 5, tight: true, wide: false }, l.now)), /, 5 s Waiting on you: Job 5$/)
  assert.deepEqual([fitOf(5, 900, 13), fitOf(5, 330, 12), fitOf(9, 180, 13)].map(f => [f.room, f.tight]), [[5, false], [2, false], [1, true]])
  assert.equal(crewOf(s, all, drawn(), { now: l.now + QUIET }).every(h => h.rank === 2), true)
})

test('thousands of characters stay behind one more press', () => {
  const html = more => ownItemHTML(ran('make x', more), { ...idle, title: 'First mate' }, true)
  assert.match(html({ output: 'z'.repeat(18204) }), /Show all 18,204 characters/); assert.ok(!html({ output: 'z'.repeat(1900) }).includes('Show all'))
})

test('an edit with nothing in its list still gives a line', () => {
  const line = seen({ name: 'MultiEdit', input: { file_path: '/a', edits: [null, { old_string: 'x', new_string: 'y' }] } })
  assert.match(JSON.stringify(line), /-x\\n\+y/)
})
