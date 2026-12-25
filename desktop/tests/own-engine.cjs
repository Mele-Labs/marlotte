'use strict'
// What the Engine is asked to keep of a conversation, and what each of its answers means.
const engineRoles = require('./fakes/roles.cjs')
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { engine, parts, said, heard, ran, ended } = require('../own-engine.cjs')
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'own-engine-')), cli = path.join(base, 'marlotte')
after(() => fs.rmSync(base, { recursive: true, force: true }))
const answers = (reply, code = 0) => fs.writeFileSync(cli, `#!/bin/sh\necho "$@" >> "${base}/calls"\ncat >> "${base}/input"\ncat <<'END'\n${JSON.stringify(reply)}\nEND\nexit ${code}\n`, { mode: 0o700 })
const failed = (code, more) => ({ ok: false, error: { code, message: 'Said by the Engine.', ...more } })
const receipt = op => ({ op, caller: { binding: 'bd_1' } })

test('long words are cut at paragraphs into what the Engine keeps, and joined are the same words', () => {
  for (const text of ['short', 'é'.repeat(5000), '🙂'.repeat(3000), 'word '.repeat(3000).trim(), ('p'.repeat(900) + '\n\n').repeat(12).trim(), 'x' + ' '.repeat(9000) + 'y']) {
    const out = parts(text)
    assert.ok(out.every(p => Buffer.byteLength(p) <= 4096 && p.trim() && p.isWellFormed()))
    if (!text.includes('  ')) assert.equal(out.join(''), text)
  }
  assert.ok(parts(('p'.repeat(900) + '\n\n').repeat(12)).slice(0, -1).every(p => p.endsWith('\n\n')))
})

test('what was attached and what was open are part of the words, and read back as themselves', () => {
  const about = { kind: 'Page', id: 'p-1', name: 'A "b"]\n[Attached: ["x"]]' }
  for (const [text, more] of [['Look', { pictures: ['a]\n.png', 'b'] }], ['', { pictures: ['a'] }], ['Look', { about }], ['Two\n\nlines', { pictures: ['a'], about }],
    ['Look', { about: { ...about, passage: { text: '- Rope\u2028and\n\n- [ ] "Lamps"]]\n[Typed: [2]]', blocks: ['para_1', 'para_2'], words: true, revision: 3, behind: true } } }], ['Look', { about: { ...about, passage: { text: 'Long words. '.repeat(900), blocks: [] } } }]])
    assert.deepEqual(heard(parts(said(text, more)).join('')), { text, ...more })
  assert.deepEqual(heard('Look\n\n[Open: ["Page","A","p",{"text":7}]]'), { text: 'Look', about: { kind: 'Page', name: 'A', id: 'p' } })
  for (const text of ['Hello', '[Attached: nothing]', '[Open: ["a"', 'see [Open: ["a","b","c"]] here']) assert.deepEqual(heard(text), { text })
})

test('a command that was run opens again whatever it printed, and so do words like it, at once', () => {
  const run = { of: 'ms_1', block: 0, folder: '/a "b"}]', command: 'echo "}][Ended: {" \\' }, end = { code: 0, ms: 5, output: 'x\u2028'.repeat(20_000) + '}]' }
  assert.deepEqual(heard(ran(run)), { kind: 'run', ...run })
  const same = [ran(run) + ' and more', '[Ran: {"of"}]', '[Ran: {' + '"a'.repeat(20_000), '[Open: []]'.repeat(5000) + '\u2028', '[Ran: ' + '{}'.repeat(20_000) + '\u2028]', '\n\n[Open: ['.repeat(5000)]
  // What never ends can't be waited for in this program.
  const at = JSON.stringify(path.join(__dirname, '../own-engine.cjs')), file = path.join(base, 'heard.cjs')
  fs.writeFileSync(file, `const { heard } = require(${at}); console.log(JSON.stringify(${JSON.stringify([ran(run) + ended(end), ran(run) + ended(end).slice(0, 4000), ...same])}.map(heard)))`)
  const [back, part, ...rest] = JSON.parse(require('node:child_process').execFileSync(process.execPath, [file], { timeout: 5000, encoding: 'utf8', maxBuffer: 1e8 }))
  assert.deepEqual(back, { kind: 'run', ...run, ...end })
  // Only part of how it ended came: it ran, and how it ended isn't known.
  assert.deepEqual(part, { kind: 'run', ...run })
  assert.deepEqual(rest, same.map(text => ({ text })))
})
test('a line the owner types that looks like Marlotte’s own is still their words', () => {
  const about = { kind: 'Voyage', id: 'v', name: 'V' }
  for (const text of ['[Carries: ["ve_1:ve_2"]]', 'Why does it say\n\n[Carries: ["ve_1:ve_2"]]', 'Look\n\n[Attached: ["a.png"]]\n[Open: ["Page","A","p"]]', 'Mine\n\n[Typed: [2]]', '[Typed: [0]]', ran({ command: 'ls' }), ran({ command: 'ls' }) + ended({ code: 0 })])
    for (const more of [{}, { about }, { keys: ['ve_3:ve_4'] }, { pictures: ['b.png'], about, keys: ['ve_3:skipped'] }]) assert.deepEqual(heard(said(text, more)), { text, ...more }, text)
  assert.equal(said('Hello', {}), 'Hello')
  assert.equal(heard('Not Marlotte’s\n\n[Typed: [2]]').text, 'Not Marlotte’s\n\n[Typed: [2]]')
})

test('the owner’s words go as the owner, in parts, and an outcome nobody saw is asked for once more', async () => {
  const posts = []
  let fail = 1
  const native = { async postConversation(role, body, key, first) {
    posts.push([role, key, first])
    if (key.endsWith('-2') && fail-- > 0) throw Error('lost')
    return { state: 'posted', thread: 'th_1', message: 'ms_' + key, seq: posts.length }
  } }
  const e = engine({ cli, home: base, native, submit: fn => fn() })
  const out = await e.tell('first-mate', 'id', 'a'.repeat(5000))
  assert.deepEqual([out.state, out.thread, out.messages], ['posted', 'th_1', ['ms_id-1', 'ms_id-2']])
  assert.deepEqual(posts, [['first-mate', 'id-1', undefined], ['first-mate', 'id-2', 'ms_id-1'], ['first-mate', 'id-2', 'ms_id-1']])
  // Asked for twice, and only the second never got there: the first may still be kept.
  const twice = [{ state: 'unknown' }, { state: 'unavailable' }]
  assert.equal((await engine({ cli, home: base, native: { postConversation: async () => twice.shift() }, submit: fn => fn() }).tell('first-mate', 'id', 'a')).state, 'unknown')
  for (const [answer, state] of [[{ state: 'unavailable' }, 'offline'], [{ state: 'refused', code: 'x' }, 'refused'], [{ state: 'unsupported' }, 'refused'], [{ state: 'unknown' }, 'unknown']])
    assert.equal((await engine({ cli, home: base, native: { postConversation: async () => answer }, submit: fn => fn() }).tell('first-mate', 'id', 'a')).state, state)
})

test('First mate’s words go under its own binding', async () => {
  const e = engine({ cli, home: base, native: {}, submit: fn => fn() })
  answers({ ok: true, receipt: receipt('threads.post'), result: { message: 'ms_1', seq: 4 } })
  assert.deepEqual(await e.answer('cl_1', 'th_1', 'id', 'Done'), { state: 'posted', thread: 'th_1', messages: ['ms_1'], seq: 4 })
  assert.match(fs.readFileSync(path.join(base, 'calls'), 'utf8'), /threads\.post --op-version 1 --binding \S+\/bindings\/cl_1\.token --idempotency-key id-1/)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base, 'input'), 'utf8')), { thread: 'th_1', kind: 'message', body: 'Done' })
  for (const [reply, code, state] of [
    [{ ok: true, receipt: receipt('threads.read'), result: {} }, 0, 'unknown'],
    // As the real CLI answers: an error's fields stand beside its code. tests/conversation.cjs asks the real one.
    [failed('forbidden', { reason: 'binding_ended' }), 1, 'ended'],
    [failed('forbidden', { reason: 'unknown_binding' }), 1, 'ended'],
    [failed('forbidden', { reason: 'not_participant' }), 1, 'refused'],
    [failed('refused', { reason: 'idempotency_key_reused' }), 1, 'refused'],
    [failed('bad_input', { field: 'body' }), 1, 'refused'],
    [failed('internal'), 1, 'unknown'], [failed('outcome_unknown'), 1, 'unknown'],
    [failed('unreachable'), 2, 'offline'], [failed('usage'), 64, 'ended'], [{}, 1, 'unknown'],
  ]) { answers(reply, code); assert.equal((await e.answer('cl_1', 'th_1', 'id', 'Done')).state, state, JSON.stringify(reply)) }
})

test('a stand-in for the Engine can’t say of a role what the Engine doesn’t', () => {
  const row = { ship: 'test', name: 'first-mate' }
  assert.deepEqual(engineRoles.roles([row]), { roles: [{ role: { kind: 'role', id: 'cr_first-mate', title: 'first-mate' }, claims: [], ...row }] })
  assert.throws(() => engineRoles.roles([{ ...row, rules: [] }]), /has no “rules”/)
  assert.throws(() => engineRoles.roles([{ ...row, holder: { binding: 'bd_1' } }]), /always has “epoch”/)
})

test('only the binding that holds the role now counts as holding it', async () => {
  const e = engine({ cli, home: base, native: {}, submit: fn => fn() }), row = { ship: 'test', name: 'first-mate' }, held = { epoch: 1, provider: 'Anthropic', harness: 'Claude Code', label: 'Marlotte on this Mac', since: '2026-12-01T00:00:00Z' }
  for (const [holder, state] of [[{ ...held, binding: 'bd_1' }, 'ok'], [{ ...held, binding: 'bd_2' }, 'ended'], [null, 'ended']]) {
    answers({ ok: true, receipt: receipt('crew.roles'), result: engineRoles.roles([{ ...row, ship: 'other', holder: { ...held, binding: 'bd_1' } }, { ...row, holder }]) })
    assert.deepEqual(await e.holder('cl_1', 'test', 'first-mate'), { state, ...(state === 'ok' ? { holder } : {}) })
  }
  // Released: the Engine refuses its token, which is an end to it and not a refusal of the question.
  answers(failed('forbidden', { reason: 'binding_ended' }), 1)
  assert.deepEqual(await e.holder('cl_1', 'test', 'first-mate'), { state: 'ended' })
})
