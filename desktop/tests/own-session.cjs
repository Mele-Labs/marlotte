'use strict'
// The owner's own Claude Code sessions, against fakes/own-claude.cjs. With OWN_REAL=1 the same tests run
// the Claude Code installed on this Mac, with a throwaway home and fakes/provider.cjs for its provider:
// nothing leaves the Mac, and no login is used.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { execFileSync } = require('node:child_process')
const real = process.env.OWN_REAL === '1'
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'own-session-')))
const home = path.join(base, 'home'), key = path.join(base, 'engine/private'), project = path.join(base, 'project')
for (const dir of [path.join(home, '.claude'), key, project]) fs.mkdirSync(dir, { recursive: true })
fs.writeFileSync(path.join(key, 'owner.token'), 'THE-OWNER-KEY')
fs.writeFileSync(path.join(home, '.claude/CLAUDE.md'), 'HIS-OWN-INSTRUCTIONS')
fs.writeFileSync(path.join(project, 'notes.txt'), 'one\ntwo\nthree\n')
const git = (...args) => execFileSync('/usr/bin/git', ['-C', project, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' })
git('init', '-q', '-b', 'main'); git('add', '.'); git('commit', '-qm', 'Start')
const program = path.join(base, 'claude')
let provider
const ready = (async () => {
  if (real) provider = await require('./fakes/provider.cjs').start()
  fs.writeFileSync(program, real
    ? `#!/bin/sh\nexport ANTHROPIC_BASE_URL=${provider.url} ANTHROPIC_API_KEY=test-only CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1\nexec "${fs.realpathSync(path.join(os.userInfo().homedir, '.local/bin/claude'))}" "$@"\n`
    : `#!/bin/sh\nexec "${process.execPath}" "${path.join(__dirname, 'fakes/own-claude.cjs')}" "$@"\n`, { mode: 0o700 })
})()
process.env.HOME = home
process.env.SHELL = '/bin/sh'
const { open, always } = require('../own-session.cjs')
const wait = ms => new Promise(go => setTimeout(go, ms))
const all = []
after(async () => { for (const s of all) await s.close(); provider?.close(); fs.rmSync(base, { recursive: true, force: true }) })
async function session(name, picks = project) {
  await ready
  const dir = path.join(base, 'host-' + name)
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 })
  const s = open({ dir, program, key }, { changed() {}, pick: async () => typeof picks === 'function' ? picks() : picks })
  all.push(s)
  const me = {
    s, dir, page: () => s.page('first-mate'), act: (action, more) => s.act({ role: 'first-mate', action, ...more }), say: (text, more) => s.act({ role: 'first-mate', action: 'send', text, ...more }),
    async until(what, test) { for (let i = 0; i < 400; i++) { const p = me.page(); const out = test(p); if (out) return out; await wait(25) } assert.fail('waited for ' + what + ': ' + JSON.stringify(me.page()).slice(-1500)) },
    idle: () => me.until('its turn to end', p => p.state === 'idle' && !p.items.some(i => i.queued) && p),
    asks: () => me.until('a question', p => p.items.find(i => i.ask?.state === 'waiting')),
    last: () => me.page().items.findLast(i => i.kind === 'role')?.text,
  }
  return me
}

test('it runs on the owner’s own setup, in its own copy of the project they picked', { timeout: 60_000 }, async () => {
  const me = await session('start')
  assert.deepEqual(await me.say('Hello'), { refused: 'project' })
  assert.deepEqual(await me.act('project'), { ok: true })
  assert.deepEqual(await me.act('open'), { ok: true })
  assert.ok(me.page().commands.length && me.page().models.length)
  assert.deepEqual(await me.say('Hello'), { ok: true })
  await me.idle()
  assert.equal(me.last(), 'You said **Hello**')
  const { folder, copy } = me.page()
  assert.ok(copy && folder.startsWith(path.join(project, '.claude/worktrees/first-mate-')))
  assert.match(git('worktree', 'list'), /first-mate-/)
  if (real) for (const words of ['HIS-OWN-INSTRUCTIONS', 'You are First mate', '"name":"Bash"', '"name":"Edit"', '"name":"Skill"', 'WebSearch']) assert.ok(provider.seen.some(x => x.includes(words)), words)
})

test('each tool call is shown, and an edit waits for the answer', { timeout: 60_000 }, async () => {
  const me = await session('tools')
  await me.act('project')
  await me.say('change notes')
  const ask = await me.asks(), { folder } = me.page()
  assert.equal(ask.name, 'Edit')
  assert.equal(ask.ask.always, 'Allow all edits this session')
  assert.equal(me.page().state, 'waiting')
  assert.match(fs.readFileSync(path.join(folder, 'notes.txt'), 'utf8'), /two/)
  assert.deepEqual(await me.act('answer', { id: ask.id, behavior: 'allow' }), { ok: true })
  assert.deepEqual(await me.act('answer', { id: ask.id, behavior: 'allow' }), { refused: 'state' })
  await me.idle()
  const done = me.page().items.filter(i => i.kind === 'tool')
  assert.deepEqual(done.map(i => [i.name, !!i.running, !!i.error]), [['Read', false, false], ['Edit', false, false]])
  assert.match(done[1].patch, /-two\n\+TWO/)
  assert.match(fs.readFileSync(path.join(folder, 'notes.txt'), 'utf8'), /TWO/)
  assert.match(fs.readFileSync(path.join(project, 'notes.txt'), 'utf8'), /two/) // the owner's own files
})

test('no is no, with the owner’s words, and Always allow is Claude Code’s own rule', { timeout: 60_000 }, async () => {
  const me = await session('answers')
  await me.act('project')
  await me.say('make a file')
  let ask = await me.asks()
  assert.match(ask.ask.always, /^Always allow Bash\(touch made/)
  await me.act('answer', { id: ask.id, behavior: 'deny', message: 'Not that name' })
  await me.idle()
  const no = me.page().items.find(i => i.id === ask.id)
  assert.deepEqual([no.ask.state, no.ask.said, no.error, no.output.includes('Not that name')], ['denied', 'Not that name', true, true])
  assert.ok(!fs.existsSync(path.join(me.page().folder, 'made')))
  await me.say('make a file')
  ask = await me.asks()
  await me.act('answer', { id: ask.id, behavior: 'always' })
  await me.idle()
  assert.ok(fs.existsSync(path.join(me.page().folder, 'made')))
  assert.equal(me.page().mode, 'default') // the rule only, never a mode nobody chose
  if (real) assert.ok([me.page().folder, project].some(dir => { try { return /touch made/.test(fs.readFileSync(path.join(dir, '.claude/settings.local.json'), 'utf8')) } catch { return false } }))
  await me.say('make a file')
  await me.until('no more asking', p => p.state === 'idle' && p.items.filter(i => i.name === 'Bash' && !i.running).length === 3)
  assert.equal(me.page().items.findLast(i => i.name === 'Bash').ask, undefined)
})

test('a question is answered in place', { timeout: 60_000 }, async () => {
  const me = await session('question')
  await me.act('project')
  await me.say('ask me')
  const ask = await me.asks()
  await assert.rejects(me.act('answer', { id: ask.id, behavior: 'allow' }))
  assert.equal(me.page().items.find(i => i.id === ask.id).ask.state, 'waiting')
  await me.act('answer', { id: ask.id, behavior: 'allow', answers: { 'Who gets a reminder?': 'Everyone' } })
  await me.idle()
  assert.match(me.last(), /Who gets a reminder\?.*Everyone/)
})

test('it starts in the mode their settings give, and the pickers change mode and model', { timeout: 60_000 }, async () => {
  const settings = path.join(home, '.claude/settings.json')
  fs.writeFileSync(settings, JSON.stringify({ permissions: { defaultMode: 'acceptEdits' } }))
  const me = await session('mode')
  await me.act('project')
  await me.act('open')
  assert.equal(me.page().mode, 'acceptEdits')
  fs.rmSync(settings)
  assert.deepEqual(await me.act('mode', { value: 'default' }), { ok: true })
  assert.deepEqual(await me.act('model', { value: 'haiku' }), { ok: true })
  await me.say('Hello')
  await me.idle()
  assert.deepEqual([me.page().mode, me.page().model], ['default', 'haiku'])
  await assert.rejects(me.act('mode', { value: 'bypassPermissions' }))
})

test('messages wait their turn, and Stop ends one turn at a time', { timeout: 60_000 }, async () => {
  const me = await session('stop')
  await me.act('project')
  await me.say('take your time')
  await me.until('writing', p => p.items.some(i => i.writing))
  await me.say('take your time again')
  const waits = me.page().order.at(-1)
  assert.equal(me.page().items.find(i => i.id === waits).queued, true)
  await me.act('stop')
  await me.until('the next one', p => !p.items.find(i => i.id === waits).queued && p.items.find(i => i.writing) && !p.stopping)
  // Within seconds of the first: it is the second reply's, and the session stays.
  await me.act('stop')
  await me.idle()
  assert.equal(me.page().items.filter(i => i.event === 'cut').length, 2)
  await me.say('Hello')
  await me.idle()
  assert.equal(me.last(), 'You said **Hello**')
})

test('the conversation and its memory outlive the app, and a session Claude Code no longer has', { timeout: 60_000 }, async () => {
  const me = await session('restart')
  await me.act('project')
  await me.say('Hello')
  await me.idle()
  const { folder } = me.page()
  await me.s.close()
  const back = await session('restart')
  assert.deepEqual(back.page().items.map(i => i.text), ['Hello', 'You said **Hello**'])
  await back.say('what have I said')
  await back.idle()
  assert.match(back.last(), /- Hello/)
  assert.equal(back.page().folder, folder)
  await back.s.close()
  fs.rmSync(path.join(home, '.claude'), { recursive: true })
  fs.mkdirSync(path.join(home, '.claude'))
  const anew = await session('restart')
  assert.deepEqual(await anew.say('what have I said'), { ok: true })
  await anew.idle()
  assert.equal(anew.page().folder, folder) // and what was made there
  assert.ok(anew.page().items.some(i => i.event === 'recalled'))
  assert.match(anew.last(), /Hello/)
})

test('a copy opened and never used is used the next time', { timeout: 60_000 }, async () => {
  const copies = () => git('worktree', 'list').trim().split('\n').length, before = copies()
  for (let n = 0; n < 2; n++) {
    const me = await session('unused')
    if (!n) await me.act('project')
    assert.deepEqual(await me.act('open'), { ok: true })
    await me.s.close()
    assert.equal(copies(), before + 1)
  }
  const me = await session('unused')
  await me.say('Hello')
  await me.idle()
  assert.equal(copies(), before + 1)
  await me.act('new')
  await me.say('Hello')
  await me.idle()
  assert.equal(copies(), before + 2)
})

test('another project, or a new session, starts afresh', { timeout: 60_000 }, async () => {
  const other = path.join(base, 'other')
  fs.mkdirSync(other)
  let picks = project
  const me = await session('afresh', () => picks)
  await me.act('project')
  await me.act('open')
  picks = other
  assert.deepEqual(await me.act('project'), { ok: true })
  await me.say('Hello')
  await me.idle()
  assert.equal(me.page().folder, other) // no git there, so no copy
  await me.act('new')
  await me.s.close()
  const back = await session('afresh', () => picks)
  await back.say('what have I said')
  await back.idle()
  assert.doesNotMatch(back.last(), /Hello/)
  assert.ok(back.page().items.some(i => i.text === 'Hello')) // still there to read
})

test('a history that can’t be read is set aside, and a long one is moved, never dropped', async () => {
  const dir = path.join(base, 'host-old'), file = path.join(dir, 'first-mate.conversation.json')
  fs.mkdirSync(dir, { mode: 0o700 })
  fs.writeFileSync(file, 'not json', { mode: 0o600 })
  let me = await session('old')
  assert.equal(me.page().items[0].event, 'unread')
  await me.act('project')
  assert.equal(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find(n => n.includes('unread'))), 'utf8'), 'not json')
  await me.s.close()
  const thread = Array.from({ length: 2100 }, (_, n) => ({ id: 'i' + n, at: '2026-12-23T00:00:00Z', kind: 'you', text: 'line ' + n }))
  fs.writeFileSync(file, JSON.stringify({ version: 1, at: 1, project, thread }), { mode: 0o600 })
  me = await session('old')
  await me.act('project')
  const moved = fs.readFileSync(path.join(dir, 'first-mate.conversation-earlier.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l).text)
  assert.equal(me.page().items[0].event, 'shelved')
  assert.deepEqual([...moved, ...me.page().items.slice(1).map(i => i.text)], thread.map(i => i.text))
})

test('a start or a session that fails says why, and the next message carries on', { timeout: 60_000 }, async () => {
  const me = await session('trouble')
  await me.act('project')
  const good = fs.readFileSync(program)
  fs.writeFileSync(program, '#!/bin/sh\necho "This Mac is too old" >&2\nexit 1\n')
  assert.deepEqual(await me.say('Hello'), { refused: 'start' })
  assert.deepEqual(me.page().trouble, { why: 'didnt-start', said: 'This Mac is too old' })
  assert.deepEqual(me.page().items, []) // nothing went
  fs.writeFileSync(program, good)
  assert.deepEqual(await me.act('retry'), { ok: true })
  await me.say('Hello')
  await me.idle()
  if (real) return
  await me.say('crash')
  await me.until('the end', p => p.trouble)
  assert.deepEqual([me.page().state, me.page().trouble.why, me.page().trouble.said], ['off', 'ended', 'Something broke inside.'])
  await me.say('what have I said')
  await me.idle()
  assert.match(me.last(), /- Hello/)
})

test('Claude Code’s own commands answer below the words that asked', { timeout: 60_000 }, async () => {
  const me = await session('commands')
  await me.act('project')
  await me.say('/context')
  await me.idle()
  const items = me.page().order.map(id => me.page().items.find(i => i.id === id))
  assert.deepEqual(items.map(i => i.kind), ['you', 'role'])
  assert.match(items[1].text, /Context Usage/)
})

test('First mate is told what the owner has open', { timeout: 60_000 }, async () => {
  const me = await session('about')
  await me.act('project')
  await me.say('Hello', { about: { kind: 'Page', id: 'p-1', name: 'Reminders\n"now"', more: 1 } })
  await me.idle()
  assert.deepEqual([me.page().items[0].text, me.page().items[0].about], ['Hello', { kind: 'Page', id: 'p-1', name: 'Reminders\n"now"' }])
  if (real) assert.ok(provider.seen.some(x => x.includes(JSON.stringify('the owner has the Page "Reminders\\n\\"now\\"" open, id "p-1"').slice(1, -1))))
  else assert.match(me.last(), /the owner has the Page "Reminders\\n\\"now\\"" open, id "p-1"/)
  await assert.rejects(me.say('Hello', { about: { kind: 'Thing', id: 'p-1', name: 'x' } }))
})

test('@ offers the project’s files', { timeout: 60_000 }, async () => {
  const me = await session('files')
  await me.act('project')
  assert.deepEqual(await me.s.files('first-mate', 'not'), ['notes.txt'])
  const picture = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  await me.say('Hello', { images: [picture] })
  await me.idle()
  assert.equal(me.last(), 'You said **Hello** with 1 picture')
  await assert.rejects(me.say('Hello', { images: ['file:///etc/passwd'] }))
})

test('a helper’s work shows under it, and what it asks is answered the same way', { timeout: 60_000 }, async () => {
  const me = await session('helper')
  await me.act('project')
  await me.say('send a helper')
  const ask = await me.asks()
  assert.equal(ask.name, 'Edit')
  await me.act('answer', { id: ask.id, behavior: 'allow' })
  await me.until('the helper to end', p => p.state === 'idle' && p.items.some(i => i.text === 'The helper is done.') && p)
  await wait(500)
  const tools = me.page().items.filter(i => i.kind === 'tool'), helper = tools.find(i => i.name === 'Agent')
  assert.deepEqual(tools.map(i => [i.name, i.parent === helper.use, !!i.running, !!i.error]), [['Agent', false, false, false], ['Read', true, false, false], ['Edit', true, false, false]])
  assert.match(fs.readFileSync(path.join(me.page().folder, 'notes.txt'), 'utf8'), /TWO/)
})

test('the file tools can’t read the Engine’s owner key', { timeout: 60_000, skip: !real && 'needs the real program' }, async () => {
  const me = await session('key')
  await me.act('project')
  await me.act('mode', { value: 'auto' })
  for (const words of ['read ' + path.join(key, 'owner.token'), 'cat ' + path.join(key, 'owner.token')]) {
    await me.say(words)
    await me.idle()
    assert.equal(me.page().items.findLast(i => i.kind === 'tool').error, true)
  }
  await me.say(`Hello @${path.join(key, 'owner.token')}`)
  await me.idle()
  assert.ok(!provider.seen.some(x => x.includes('THE-OWNER-KEY')))
})

test('what Always allow would save', () => {
  assert.equal(always(undefined), undefined)
  assert.deepEqual(always([{ type: 'setMode', mode: 'acceptEdits' }]).words, 'Allow all edits this session')
  const rule = { type: 'addRules', rules: [{ toolName: 'WebSearch' }] }
  assert.deepEqual(always([{ type: 'setMode', mode: 'acceptEdits' }, rule]), { updates: [rule], words: 'Always allow WebSearch' })
})
