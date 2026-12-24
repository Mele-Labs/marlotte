'use strict'
// node --test desktop/tests/permission-cards.cjs. macOS only, offline.
//
// Write and Edit requests, from an agent's own words to the card the owner reads
// and back. It drives the real crew host, supervisor, protocol and card in the
// offline persistent session. The agent, Engine replies and folders are synthetic.
//
// The card is read back to the text it stands for and compared with the request,
// so a card that drops, alters or can't tell apart any of it fails here.
const engineRoles = require('./fakes/roles.cjs')
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')
const { open } = require('../crew-host.cjs')

const mac = { skip: process.platform !== 'darwin' }
const SHIP = 'marlotte-test', CLAIM = 'cl_cards', ROLE = 'engineer'
const LABELS = { File: 'file_path', 'New content': 'content', Replace: 'old_string', With: 'new_string', 'Every match': 'replace_all' }
const SOURCE = "export const word = 'recieve'\nexport const greet = () => word\n"
const LONG = 'x'.repeat(4000)
let t

const holder = { binding: 'bd_1', epoch: 1, provider: 'Synthetic', harness: 'Offline test', label: 'Marlotte on this Mac', since: '2026-12-17T00:00:00Z' }
const reply = () => ({
  ok: true,
  result: engineRoles.roles([{ role: { kind: 'role', id: 'cr_eng', title: 'Engineer' }, ship: SHIP, name: ROLE, holder, claims: [] }]),
  receipt: { id: 'rc_1', op: 'crew.roles', v: 1, at: '2026-12-17T00:00:00Z', outcome: 'ok',
    caller: { kind: 'agent', id: ROLE + '@' + SHIP, via: 'socket', binding: 'bd_1', epoch: 1 } },
})

const view = () => t.host.view().roles.find(r => r.name === ROLE)
async function until(f, what) {
  for (const end = Date.now() + 10000; Date.now() < end; await new Promise(r => setTimeout(r, 10))) { const x = f(); if (x) return x }
  assert.fail(what + ': ' + JSON.stringify(t.host.view()))
}
const lines = () => { try { return fs.readFileSync(join(t.work, 'received.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)) } catch { return [] } }
const answers = () => lines().filter(r => r.type === 'control_response')

// The page's own text, and the request text that the card's spelling stands for.
const plain = html => html.replace(/<[^>]+>/g, '')
  .replace(/&(lt|gt|quot|#39|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", amp: '&' })[n])
const meant = s => s.replace(/\\(?:\\|n\n|t|r|x([0-9A-F]{2})|u\{([0-9A-F]+)\})/g, (all, x, u) =>
  x || u ? String.fromCodePoint(parseInt(x ?? u, 16)) : { '\\\\': '\\', '\\n\n': '\n', '\\t': '\t', '\\r': '\r' }[all])

// Ask for one thing and read the card on the page.
async function ask(request) {
  fs.writeFileSync(join(t.work, 'requests.json'), JSON.stringify({ go: request }))
  await until(() => view().composer === undefined, 'the composer opens')
  assert.deepEqual(await t.host.act({ role: ROLE, action: 'send', text: 'go' }), { ok: true })
  const card = await until(() => view().thread.findLast(i => i.kind === 'card' && i.state === 'waiting'), 'a card waits')
  return { card, ...read(card) }
}
function read(card) {
  const html = t.page({ ...view(), thread: [card] }, false, new Date())
  const fields = [...html.matchAll(/<div data-card-field><p data-card-label>(.*?)<\/p>(?:<pre data-card-subject[^>]*>([\s\S]*?)<\/pre>)?<\/div>/g)]
    .map(m => ({ label: plain(m[1]), text: m[2] === undefined ? undefined : plain(m[2]) }))
  const buttons = [...html.matchAll(/<button\b[^>]*data-crew-action="answer"[^>]*>([^<]*)/g)]
    .map(m => ({ words: m[1], behavior: /data-crew-behavior="(\w+)"/.exec(m[0])[1], id: /data-crew-id="([^"]+)"/.exec(m[0])[1], off: / disabled/.test(m[0]) }))
  return { html, words: plain(html), fields, buttons }
}
const answer = (card, behavior) => t.host.act({ role: ROLE, action: 'answer', id: card.id, behavior })
const state = card => view().thread.find(i => i.id === card.id).state

before(async () => {
  if (mac.skip) return
  const root = fs.realpathSync(fs.mkdtempSync(join(os.tmpdir(), 'permission-cards-')))
  t = { root }
  const dir = (...p) => { const d = join(root, ...p); fs.mkdirSync(d, { recursive: true, mode: 0o700 }); return d }
  const repo = dir('repo'), home = dir('fleet'), hostDir = dir('host'), worktrees = dir('worktrees')
  const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: repo, stdio: 'ignore',
    env: { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null' } })
  git('init', '-q', '-b', 'main')
  git('-c', 'user.name=x', '-c', 'user.email=x', 'commit', '-q', '--allow-empty', '-m', 'empty')
  dir('repo', '.marlotte', 'crew')
  fs.writeFileSync(join(dir('fleet', 'bindings'), CLAIM + '.token'), '{}', { mode: 0o600 })
  const agent = join(root, 'agent')
  fs.writeFileSync(agent, `#!${process.execPath}\nrequire(${JSON.stringify(join(__dirname, 'fakes', 'fake-card-agent.cjs'))}).main()\n`, { mode: 0o700 })

  const ui = dir('ui')
  execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', ui,
    'workspace/components/crew-conversation.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
  t.page = require(join(ui, 'components/crew-conversation.js')).crewPageHTML

  t.work = join(worktrees, ROLE)
  t.host = open({ ship: SHIP, repo, cli: agent, cliHash: '0'.repeat(64), home, hostDir, claude: agent, worktrees, requiresHosted: true }, {
    exec: async () => reply(),
    supervisorOptions: { mac: dir('mac'), grace: 200, env: { HOME: dir('home'), TMPDIR: dir('tmp'), LANG: 'en_US.UTF-8' } },
    hosting: { offline: { mode: 'turns' }, prepare: async input => ({ ...input, claim: CLAIM, request: 'rq_cards',
      recordProcess: () => true, activate: () => true, invalidate: () => true,
      finish: async () => ({ claim: CLAIM, request: 'rq_cards', receipt: 'rc_exit', state: 'withdrawn' }) }) },
  })
  await until(() => view(), 'the role is listed')
  assert.deepEqual(await t.host.act({ role: ROLE, action: 'start' }), { ok: true })
})
after(async () => {
  await t?.host?.close()
  if (t) fs.rmSync(t.root, { recursive: true, force: true })
})

const at = name => join(t.work, name)
const edit = (old_string, new_string, extra) => () => ({ tool: 'Edit', input: { file_path: at('greeting.ts'), old_string, new_string, ...extra } })
const write = (content, name = 'new.ts') => () => ({ tool: 'Write', input: { file_path: at(name), content } })

const exact = {
  'a one-line source correction': [edit("word = 'recieve'", "word = 'receive'"), { Replace: "word = 'recieve'", With: "word = 'receive'" }],
  'non-ASCII text': [edit("'recieve'", "'Grüße aus Zürich, 東京 🚢'"), { With: "'Grüße aus Zürich, 東京 🚢'" }],
  'a non-ASCII path': [write('Olá\n', 'café-東京.md'), { 'New content': 'Olá\\n\n' }, true],
  'a whole file': [write("export const greet = () => {\n\treturn '世界'\n}\n"), { 'New content': "export const greet = () => {\\n\n\\treturn '世界'\\n\n}\\n\n" }],
  'an empty file': [write(''), { 'New content': undefined }],
  'a deletion': [edit("export const greet = () => word\n", ''), { With: undefined }],
  'every match': [edit('word', 'term', { replace_all: true }), { 'Every match': 'true' }],
  'markup, entities and escapes as text': [write('<b>&amp;</b> "\\n" \\u{0430}'), { 'New content': '<b>&amp;</b> "\\\\n" \\\\u{0430}' }],
  'spaces at the end': [edit("'recieve'", "'receive'  "), { With: "'receive'\\x20\\x20" }],
  'right-to-left words in code': [edit("'recieve'", "role != 'א' && 1 < 2 || 'שלום עולם'"), { With: "role != 'א' && 1 < 2 || 'שלום עולם'" }],
  'a path that passes for another': [write('x', '\u0430dmin\u2571b\u200b'), { File: () => at('\u0430dmin\u2571b\\u{200B}') }, true],
  'Russian and Persian content': [edit("'recieve'", "'Привет می\u200cخواهم'"), { With: "'Привет می\u200cخواهم'" }],
  'marks that reorder or hide': [edit("'recieve'", "'a\u202eb\u200bc'"), { With: "'a\\u{202E}b\\u{200B}c'" }],
}
for (const [name, [make, expect, marked = false]] of Object.entries(exact)) test('exact: ' + name, mac, async () => {
  fs.writeFileSync(at('greeting.ts'), SOURCE)
  const request = make(), { input } = request, target = input.file_path
  const { card, words, fields, buttons } = await ask(request)
  assert.match(words, request.tool === 'Write' ? /Engineer asks to write a whole file/ : /Engineer asks to change a file/)

  // Every argument is on the card, once, and stands for exactly what was asked.
  const seen = Object.fromEntries(fields.map(f => [LABELS[f.label.replace(/Empty$/, '')], f.text === undefined ? '' : meant(f.text)]))
  assert.equal(fields.length, Object.keys(input).length)
  assert.deepEqual(seen, Object.fromEntries(Object.entries(input).map(([k, v]) => [k, String(v)])))
  for (const [label, text] of Object.entries(expect)) {
    const f = fields.find(x => x.label === label || x.label === label + 'Empty')
    assert.deepEqual([f?.text, f?.label], [typeof text === 'function' ? text() : text, text === undefined ? label + 'Empty' : label])
  }
  assert.equal(/Marked characters may not be the letters they look like/.test(words), marked)

  // Deny and Allow once, both on, for this card alone. Nothing is changed yet.
  assert.deepEqual(buttons, [{ words: 'Deny', behavior: 'deny', id: card.id, off: false }, { words: 'Allow once', behavior: 'allow', id: card.id, off: false }])
  const sent = answers().length, was = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : undefined
  if (request.tool === 'Edit') assert.equal(was, SOURCE)

  assert.deepEqual(await answer(card, 'allow'), { ok: true })
  await until(() => state(card) === 'allowed', 'the card settles')
  await assert.rejects(answer(card, 'allow'), 'one card answers once')
  const got = answers().slice(sent)
  assert.equal(got.length, 1)
  // Allowed as asked: no rewritten input and no standing rule goes with it.
  assert.deepEqual(got[0].response.response, { behavior: 'allow' })
  const shown = f => seen[f]
  assert.equal(fs.readFileSync(target, 'utf8'), request.tool === 'Write' ? shown('content')
    : seen.replace_all === 'true' ? was.replaceAll(shown('old_string'), () => shown('new_string')) : was.replace(shown('old_string'), () => shown('new_string')))
  assert.deepEqual(read(view().thread.find(i => i.id === card.id)).buttons, [])
})

const unclear = {
  'too long to show': [() => ({ tool: 'Write', input: { file_path: at('new.ts'), content: LONG + 'tail()' } }), 'long', /too long to show in full, so Allow once is off/],
  'an edit whose end is out of sight': [edit('a', LONG + 'tail()'), 'long', /too long to show in full, so Allow once is off/],
  'an argument the card has no name for': [edit('a', 'b', { mode: 'force' }), 'field', /so Allow once is off/],
  'no path': [() => ({ tool: 'Write', input: { content: 'x' } }), 'missing', /so Allow once is off/],
  'no old text': [() => ({ tool: 'Edit', input: { file_path: at('greeting.ts'), new_string: 'x' } }), 'missing', /so Allow once is off/],
  'text that is not text': [() => ({ tool: 'Write', input: { file_path: at('new.ts'), content: { a: 1 } } }), 'type', /so Allow once is off/],
  'no link to its result': [() => ({ ...write('x')(), anonymous: true }), 'use', /so Allow once is off/],
}
for (const [name, [make, why, words]] of Object.entries(unclear)) test('cannot be approved: ' + name, mac, async () => {
  fs.writeFileSync(at('greeting.ts'), SOURCE)
  fs.rmSync(at('new.ts'), { force: true })
  const got = await ask(make()), { card, buttons } = got
  assert.equal(card.unclear, why)
  assert.match(got.words, words)
  assert.deepEqual(buttons.map(b => [b.words, b.off]), [['Deny', false], ['Allow once', true]])
  if (why === 'long') {
    assert.match(got.words, /Shown in part/)
    assert.doesNotMatch(got.words, /tail\(\)/)
  }

  // Past the disabled button, the host refuses too and the agent hears nothing.
  const sent = answers().length
  assert.deepEqual(await answer(card, 'allow'), { refused: 'unclear' })
  assert.equal(state(card), 'waiting')
  assert.equal(answers().length, sent)

  assert.deepEqual(await answer(card, 'deny'), { ok: true })
  await until(() => answers().length > sent, 'the agent hears')
  assert.deepEqual(answers().slice(sent).map(r => r.response.response.behavior), ['deny'])
  assert.equal(state(card), 'denied')
  assert.equal(fs.readFileSync(at('greeting.ts'), 'utf8'), SOURCE)
  assert.equal(fs.existsSync(at('new.ts')), false)
})

test('a denied change is not made', mac, async () => {
  fs.writeFileSync(at('greeting.ts'), SOURCE)
  const { card } = await ask(exact['a one-line source correction'][0]())
  const sent = answers().length
  assert.deepEqual(await answer(card, 'deny'), { ok: true })
  await until(() => answers().length > sent, 'the agent hears')
  await assert.rejects(answer(card, 'allow'))
  assert.equal(fs.readFileSync(at('greeting.ts'), 'utf8'), SOURCE)
})
