'use strict'
// node --test desktop/tests/first-mate-protocol.cjs. The fixtures are
// synthetic, written to the stream-json shapes as read before A0. The adapter
// must never throw on input, never pass a raw object on, and refuse what the
// host may not continue with.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const fm = require('../first-mate-protocol.cjs')

const CANARY = 'CANARY-fm-5e1d'
const fixture = name => fs.readFileSync(join(__dirname, 'fixtures', 'first-mate', name + '.jsonl'))
const run = (bytes, chunks = [bytes]) => {
  const s = fm.session()
  const events = chunks.flatMap(c => s.push(c))
  return { s, events }
}
const kinds = events => events.map(e => e.kind)
const lines = bytes => bytes.toString('utf8').split('\n').filter(Boolean)

test('a turn reads as init, text, a tool, a card and a result', () => {
  const { s, events } = run(fixture('turn'))
  assert.deepEqual(kinds(events), ['init', 'unsupported', 'unsupported', 'delta', 'delta', 'unsupported',
    'assistant', 'permission', 'user', 'assistant', 'result'])
  assert.deepEqual(events[0], { kind: 'init', session: '00000000-0000-4000-8000-000000000001', model: 'example-model', mode: 'default' })
  assert.equal(events[3].text + events[4].text, 'Checking the café branch — ✓ next.')
  assert.deepEqual(events[6].blocks, [
    { kind: 'text', text: 'Checking the café branch — ✓ next.' },
    { kind: 'tool', name: 'Bash', use: 'toolu_example_1', preview: `{"command":"git status --short # ${CANARY}","description":"Show status"}` },
  ])
  assert.equal(events[6].omitted, 1)
  assert.deepEqual(events[7], { kind: 'permission', id: 'req-example-1', tool: 'Bash', use: 'toolu_example_1',
    fields: [{ name: 'command', text: `git status --short # ${CANARY}` }], reason: 'Show status' })
  assert.deepEqual(events[10], { kind: 'result', session: '00000000-0000-4000-8000-000000000001', error: false, outcome: 'done', duration: 1234,
    usage: { input_tokens: 1, output_tokens: 1, cost_usd: 0.01 } })
  assert.deepEqual(s.pending, ['req-example-1'])
  assert.equal(s.refused, undefined)
})

test('a split at every byte offset reads the same as the whole', () => {
  const bytes = fixture('turn')
  const whole = run(bytes).events
  for (let i = 0; i <= bytes.length; i++) {
    assert.deepEqual(run(bytes, [bytes.subarray(0, i), bytes.subarray(i)]).events, whole, `split at ${i}`)
  }
  // One byte at a time, through every multi-byte character too.
  const single = run(bytes, [...bytes].map(b => Buffer.from([b]))).events
  assert.deepEqual(single, whole)
})

test('the canary appears only in projected preview text', () => {
  const events = [...run(fixture('turn')).events, ...run(fixture('unknown')).events]
  const previews = []
  const strip = v => {
    if (Array.isArray(v)) return v.map(strip)
    if (v && typeof v === 'object') {
      const out = {}
      for (const [k, x] of Object.entries(v)) {
        // fields show the input a card asks about; reason previews the tool's description.
        if (k === 'preview') previews.push(x)
        else if (k === 'fields') previews.push(...x.map(f => f.text))
        else if (k === 'reason') assert.equal(x.includes(CANARY), false)
        else out[k] = strip(x)
      }
      return out
    }
    return v
  }
  const rest = JSON.stringify(strip(events))
  assert.equal(rest.includes(CANARY), false)
  assert.ok(previews.length >= 2 && previews.every(p => p.includes(CANARY)))
  // And the fixture does carry it in places the projection must drop.
  assert.ok(fixture('turn').toString().split(CANARY).length - 1 >= 5)
})

test('events hold only their projected fields, never input objects', () => {
  const allowed = {
    init: ['kind', 'session', 'model', 'mode', 'repeat'], delta: ['kind', 'text'], assistant: ['kind', 'blocks', 'omitted', 'aborted'],
    permission: ['kind', 'id', 'tool', 'use', 'fields', 'reason', 'unclear'], result: ['kind', 'session', 'error', 'outcome', 'duration', 'beforeInit', 'usage'],
    unsupported: ['kind', 'reason', 'type', 'id'], refused: ['kind', 'reason', 'id'], declined: ['kind', 'id', 'reason'],
    user: ['kind', 'blocks', 'omitted'], stale: ['kind', 'ids'], interrupted: ['kind', 'id', 'ok'],
  }
  const names = fs.readdirSync(join(__dirname, 'fixtures', 'first-mate')).map(f => f.replace(/\.jsonl$/, ''))
  for (const name of names) {
    for (const e of run(fixture(name)).events) {
      assert.ok(Object.keys(e).every(k => allowed[e.kind].includes(k)), `${name}: ${JSON.stringify(e)}`)
      for (const b of e.blocks ?? []) {
        assert.ok(Object.keys(b).every(k => ['kind', 'text', 'name', 'preview', 'error', 'use'].includes(k)))
        assert.ok(Object.entries(b).every(([k, v]) => typeof v === (k === 'error' ? 'boolean' : 'string')))
      }
      for (const v of e.ids ?? []) assert.equal(typeof v, 'string')
      // fields: name and text strings, and four flags, nothing else.
      for (const f of e.fields ?? []) {
        assert.ok(Object.keys(f).every(k => ['name', 'text', 'prose', 'mark', 'empty', 'cut'].includes(k)), `${name}: ${JSON.stringify(f)}`)
        assert.ok(typeof f.name === 'string' && typeof f.text === 'string' && [f.prose, f.mark, f.empty, f.cut].every(v => v === undefined || v === true))
      }
      // usage is the one object kept: numbers under known names only.
      for (const [k, v] of Object.entries(e.usage ?? {}))
        assert.ok(['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'cost_usd'].includes(k) && typeof v === 'number', `${name}.usage.${k}`)
      for (const [k, v] of Object.entries(e)) if (k !== 'blocks' && k !== 'ids' && k !== 'usage' && k !== 'fields') assert.notEqual(typeof v, 'object', `${name}.${k}`)
    }
  }
})

test('init in bypassPermissions refuses the session and nothing after it is read', () => {
  const { s, events } = run(fixture('bypass'))
  assert.deepEqual(kinds(events), ['init', 'refused'])
  assert.equal(events[0].mode, 'bypassPermissions')
  assert.deepEqual(events[1], { kind: 'refused', reason: 'bypass' })
  assert.equal(s.refused, 'bypass')
  assert.deepEqual(s.push('{"type":"result","is_error":false,"session_id":"x"}\n'), [])
  assert.deepEqual(s.answer('req-example-2', 'allow'), { refused: 'session' })
  assert.deepEqual(s.send('hello'), { refused: 'session' })
  assert.deepEqual(s.interrupt(), { refused: 'session' })
})

test('init in any other mode but default is refused too', () => {
  for (const mode of ['acceptEdits', 'plan', 'dontAsk', 'auto', 'yolo']) {
    const s = fm.session()
    const out = s.push(JSON.stringify({ type: 'system', subtype: 'init', session_id: 's1', model: 'm', permissionMode: mode }) + '\n')
    assert.deepEqual(out.at(-1), { kind: 'refused', reason: 'mode' }, mode)
  }
})

test('init fails closed: auto, no mode, an unknown mode', () => {
  const cases = { 'init-auto': ['init', 'refused'], 'init-unknown-mode': ['init', 'refused'], 'init-no-mode': ['refused'] }
  for (const [name, expected] of Object.entries(cases)) {
    const { s, events } = run(fixture(name))
    assert.deepEqual(kinds(events), expected, name)
    assert.deepEqual(events.at(-1), { kind: 'refused', reason: name === 'init-no-mode' ? 'init' : 'mode' }, name)
    assert.deepEqual(s.pending, [], name)
    assert.deepEqual(s.answer('req-example-6', 'allow'), { refused: 'session' }, name)
  }
  assert.equal(run(fixture('init-auto')).events[0].mode, 'auto')
})

test('a malformed init or one with no session id refuses the session', () => {
  const inits = [
    { type: 'system', subtype: 'init', model: 'm', permissionMode: 'default' },
    { type: 'system', subtype: 'init', session_id: 'has space', model: 'm', permissionMode: 'default' },
    { type: 'system', subtype: 'init', session_id: 's1', permissionMode: 'default' },
    { type: 'system', subtype: 'init', session_id: 's1', model: 'm', permissionMode: 7 },
    { type: 'system', subtype: 'init', session_id: 's1', model: 'm', permissionMode: 'default mode' },
  ]
  for (const x of inits) {
    const s = fm.session()
    assert.deepEqual(s.push(JSON.stringify(x) + '\n'), [{ kind: 'refused', reason: 'init' }], JSON.stringify(x))
    assert.equal(s.refused, 'init')
  }
  // A later init that is malformed refuses a running session too.
  const s = fm.session()
  s.push(fixture('turn'))
  assert.deepEqual(s.push('{"type":"system","subtype":"init","session_id":"s1"}\n'), [{ kind: 'refused', reason: 'init' }])
})

test('a permission request, assistant message or text before init refuses the session', () => {
  for (const name of ['permission-before-init', 'assistant-before-init']) {
    const { s, events } = run(fixture(name))
    assert.deepEqual(events, [{ kind: 'refused', reason: 'before-init' }], name)
    assert.deepEqual(s.pending, [], name)
    assert.deepEqual(s.answer('req-example-6', 'allow'), { refused: 'session' }, name)
  }
  const delta = lines(fixture('turn'))[3]
  assert.deepEqual(fm.session().push(delta + '\n'), [{ kind: 'refused', reason: 'before-init' }])
})

test('a duplicate permission id refuses the whole session', () => {
  const { s, events } = run(fixture('duplicate-permission'))
  assert.deepEqual(kinds(events), ['init', 'permission', 'refused'])
  assert.deepEqual(events[2], { kind: 'refused', reason: 'duplicate-permission', id: 'req-example-3' })
  assert.deepEqual(events[1].fields, [{ name: 'file_path', text: '/work/example/a.txt' }, { name: 'content', text: 'first', prose: true }])
  assert.equal(s.refused, 'duplicate-permission')
  assert.deepEqual(s.pending, [])
  assert.deepEqual(s.answer('req-example-3', 'allow'), { refused: 'session' })
  assert.deepEqual(s.push(fixture('turn')), [])
  // Asked again after it was answered, or after it went stale: refused too.
  const [init, ask] = lines(fixture('duplicate-permission'))
  for (const settle of [t => assert.ok(t.answer('req-example-3', 'deny').line), t => assert.deepEqual(t.expire(), ['req-example-3'])]) {
    const t = fm.session()
    t.push(init + '\n' + ask + '\n')
    settle(t)
    assert.deepEqual(t.push(ask + '\n'), [{ kind: 'refused', reason: 'duplicate-permission', id: 'req-example-3' }])
    assert.equal(t.refused, 'duplicate-permission')
  }
})

test('an expired request is stale and cannot be answered', () => {
  const { s } = run(fixture('turn'))
  assert.deepEqual(s.expire(), ['req-example-1'])
  assert.deepEqual(s.pending, [])
  assert.deepEqual(s.answer('req-example-1', 'allow'), { refused: 'stale' })
  assert.deepEqual(s.answer('req-example-1', 'deny'), { refused: 'stale' })
  assert.deepEqual(s.expire(), [])
  assert.equal(s.refused, undefined)
})

test('an answer to an unknown or already answered id is refused', () => {
  const { s } = run(fixture('turn'))
  assert.deepEqual(s.answer('req-never-asked', 'allow'), { refused: 'unknown' })
  assert.deepEqual(s.answer('req-example-1', 'always'), { refused: 'behavior' })
  const first = s.answer('req-example-1', 'allow')
  assert.deepEqual(JSON.parse(first.line), { type: 'control_response',
    response: { subtype: 'success', request_id: 'req-example-1', response: { behavior: 'allow' } } })
  assert.deepEqual(s.answer('req-example-1', 'allow'), { refused: 'answered' })
  assert.deepEqual(s.answer('req-example-1', 'deny'), { refused: 'answered' })
  assert.deepEqual(s.pending, [])
})

// A0 shapes, as seen on claude 2.1.351 and rewritten synthetically.
const A0_SESSION = '00000000-0000-4000-8000-000000000007'
const interrupted = (interrupt = true) => {
  const all = lines(fixture('interrupt'))
  const s = fm.session()
  const events = s.push(all.slice(0, 3).join('\n') + '\n')
  if (interrupt) assert.equal(JSON.parse(s.interrupt().line).request_id, 'marlotte-interrupt-1')
  events.push(...s.push(all.slice(3).join('\n') + '\n'))
  return { s, events }
}

test('A0 init repeats every turn under one session id', () => {
  const { s, events } = interrupted()
  const inits = events.filter(e => e.kind === 'init')
  assert.deepEqual(inits, [{ kind: 'init', session: A0_SESSION, model: 'example-model', mode: 'default' },
    { kind: 'init', session: A0_SESSION, model: 'example-model', mode: 'default', repeat: true }])
  assert.equal(s.refused, undefined)
  assert.deepEqual(events.at(-1), { kind: 'result', session: A0_SESSION, error: false, outcome: 'done', duration: 10 })
})

test('A0 an init under another session id refuses the session', () => {
  const { s, events } = run(fixture('reinit'))
  assert.deepEqual(kinds(events), ['init', 'result', 'refused'])
  assert.equal(s.refused, 'init-changed')
})

test('a session started to resume one id refuses a first init under another, and keeps the one asked for', () => {
  const resumed = expect => { const s = fm.session(undefined, expect); return { s, events: s.push(fixture('turn')) } }
  const same = resumed(JSON.parse(lines(fixture('turn'))[0]).session_id)
  assert.equal(same.s.refused, undefined)
  assert.equal(same.events[0].kind, 'init')
  const other = resumed('00000000-0000-4000-8000-0000000000ff')
  assert.deepEqual(kinds(other.events), ['init', 'refused'])
  assert.equal(other.events[1].reason, 'resume-changed')
  assert.equal(other.s.refused, 'resume-changed')
  // Refused, it answers nothing more.
  assert.deepEqual(other.s.push(fixture('turn')), [])
})

test('A0 an aborted result after our interrupt is interrupted, not failed', () => {
  const { events } = interrupted()
  const aborted = events.filter(e => e.kind === 'result')[0]
  assert.deepEqual(aborted, { kind: 'result', session: A0_SESSION, error: true, outcome: 'interrupted', duration: 75000 })
  // The same lines with no interrupt asked: a failure.
  assert.equal(interrupted(false).events.filter(e => e.kind === 'result')[0].outcome, 'failed')
})

test('A0 a cancel makes the card stale and a late answer is refused, not sent', () => {
  const { s, events } = interrupted()
  assert.deepEqual(events.find(e => e.kind === 'stale'), { kind: 'stale', ids: ['req-int-1'] })
  assert.deepEqual(s.pending, [])
  assert.deepEqual(s.answer('req-int-1', 'allow'), { refused: 'stale' })
  // A cancel for an id no longer pending yields nothing.
  assert.deepEqual(s.push('{"type":"control_cancel_request","request_id":"req-int-1"}\n'), [])
})

test('A0 the interrupt ack, an aborted message and tool results are read', () => {
  const { events } = interrupted()
  assert.deepEqual(events.find(e => e.kind === 'interrupted'), { kind: 'interrupted', id: 'marlotte-interrupt-1', ok: true })
  assert.deepEqual(events.find(e => e.aborted), { kind: 'assistant', blocks: [{ kind: 'text', text: 'Partial' }], omitted: 0, aborted: true })
  assert.deepEqual(events.filter(e => e.kind === 'user'), [
    { kind: 'user', blocks: [{ kind: 'tool-result', error: true, use: 'toolu-int-1', preview: 'The user doesn\'t want to proceed with this tool use.' }], omitted: 0 },
    { kind: 'user', blocks: [{ kind: 'text', text: '[Request interrupted by user for tool use]' }], omitted: 0 },
  ])
  // A user message before init refuses the session, as an assistant one does.
  assert.equal(run('{"type":"user","message":{"role":"user","content":[]}}\n').s.refused, 'before-init')
})

test('A0 an initialize reply never passes the account, email or organization on', () => {
  const { s, events } = run(fixture('account'))
  assert.deepEqual(kinds(events), ['init', 'unsupported', 'result'])
  assert.deepEqual(events[1], { kind: 'unsupported', reason: 'ack-unknown', type: 'control_response' })
  assert.equal(JSON.stringify(events).includes(CANARY), false)
  assert.equal(s.refused, undefined)
})

test('a mode change mid-session refuses it', () => {
  const init = '{"type":"system","subtype":"init","session_id":"s-1","model":"m","permissionMode":"default"}\n'
  for (const [mode, reason] of [['acceptEdits', 'mode'], ['bypassPermissions', 'bypass'], ['plan', 'mode'], [7, 'mode']]) {
    const s = fm.session()
    s.push(init)
    assert.deepEqual(s.push(JSON.stringify({ type: 'system', subtype: 'status', permissionMode: mode }) + '\n'), [{ kind: 'refused', reason }])
    assert.equal(s.refused, reason)
  }
  const s = fm.session()
  s.push(init)
  assert.deepEqual(s.push('{"type":"system","subtype":"status","permissionMode":"default"}\n'), [])
})

test('a result before init is flagged', () => {
  const { events } = run(fixture('result-before-init'))
  assert.deepEqual(events, [{ kind: 'result', session: '00000000-0000-4000-8000-000000000004', error: true, outcome: 'failed', duration: 5, beforeInit: true }])
  const after = run(fixture('turn')).events.at(-1)
  assert.equal(after.beforeInit, undefined)
})

test('an oversized line is refused without growing, at any chunking', () => {
  const max = 64
  const big = '{"type":"assistant","message":{"content":[{"type":"text","text":"' + 'x'.repeat(200) + '"}]}}\n'
  for (const step of [1, 7, 64, 65, big.length]) {
    const s = fm.session(max)
    const out = []
    for (let i = 0; i < big.length; i += step) out.push(...s.push(big.slice(i, i + step)))
    assert.deepEqual(out, [{ kind: 'refused', reason: 'oversized' }], `step ${step}`)
    assert.equal(s.refused, 'oversized')
    assert.deepEqual(s.push('{"type":"result","is_error":false,"session_id":"s"}\n'), [])
  }
  // Exactly at the cap is still a line.
  const at = '{"type":"x","p":"' + 'y'.repeat(64 - 19) + '"}'
  assert.equal(Buffer.byteLength(at), 64)
  assert.deepEqual(fm.splitter(64).push(at + '\n'), { lines: [at], state: 'ok' })
  assert.equal(fm.splitter(64).push(at + 'z').state, 'oversized')
  assert.equal(fm.MAX_LINE, 4 * 1024 * 1024)
})

test('malformed JSON and unknown shapes are unsupported, never thrown', () => {
  const bad = ['{', 'null', '[]', '42', '"text"', '{"type":"assistant"}', '{"type":"assistant","message":{"content":"x"}}',
    '{"type":"result","session_id":"s"}', '{"type":"result","session_id":"s","is_error":false,"duration_ms":-1}',
    '{"type":"control_request","request":{"subtype":"can_use_tool","tool_name":"Bash"}}',
    '{"type":"control_request","request_id":"r","request":{"subtype":"can_use_tool","tool_name":"bad name\\n"}}',
    '{"type":"system","subtype":"init","session_id":"has space","model":"m","permissionMode":"default"}',
    '{"type":"stream_event"}', '{"type":"WEIRD TYPE"}', '\u0000\u0001', '{"__proto__":{"kind":"init"}}']
  for (const line of bad) {
    const e = fm.project(line)
    assert.equal(e.kind, 'unsupported', line)
  }
  assert.deepEqual(fm.project('{'), { kind: 'unsupported', reason: 'malformed' })
  assert.deepEqual(fm.project('{"type":"WEIRD TYPE"}'), { kind: 'unsupported', reason: 'unknown' })
  const { s, events } = run(fixture('unknown'))
  assert.deepEqual(events, [
    { kind: 'init', session: '00000000-0000-4000-8000-000000000005', model: 'example-model', mode: 'default' },
    { kind: 'unsupported', reason: 'unknown', type: 'system' },
    { kind: 'unsupported', reason: 'unknown', type: 'future_event' },
    { kind: 'declined', id: 'req-example-5', reason: 'unknown' },
    { kind: 'unsupported', reason: 'stream-event', type: 'stream_event' },
  ])
  assert.deepEqual(s.pending, [])
  // A malformed line in the stream does not end it.
  assert.deepEqual(kinds(s.push('{not json\n{"type":"result","is_error":false,"session_id":"s"}\n')), ['unsupported', 'result'])
})

test('a control_request the host cannot serve is declined, so the turn does not hang', () => {
  const init = lines(fixture('turn'))[0] + '\n'
  const asks = {
    unknown: '{"type":"control_request","request_id":"req-h1","request":{"subtype":"hook_callback","input":{"x":"' + CANARY + '"}}}',
    'permission-shape': '{"type":"control_request","request_id":"req-h2","request":{"subtype":"can_use_tool","tool_name":"bad name"}}',
  }
  for (const [reason, ask] of Object.entries(asks)) {
    const s = fm.session()
    s.push(init)
    const out = s.push(ask + '\n')
    assert.equal(out.length, 1, reason)
    assert.equal(out[0].kind, 'declined', reason)
    assert.equal(out[0].reason, reason)
    assert.equal(s.refused, undefined, reason)
    assert.deepEqual(s.pending, [], reason)
    // Declined once; it can't be answered, and asked again it refuses the session.
    assert.deepEqual(s.answer(out[0].id, 'allow'), { refused: 'answered' })
    assert.deepEqual(s.push(ask + '\n'), [{ kind: 'refused', reason: 'duplicate-permission', id: out[0].id }])
  }
  const decline = fm.encodeDecline('req-h1')
  assert.equal(decline.indexOf('\n'), decline.length - 1)
  assert.deepEqual(JSON.parse(decline), { type: 'control_response',
    response: { subtype: 'error', request_id: 'req-h1', error: 'Marlotte does not serve this request.' } })
  assert.equal(decline.includes(CANARY), false)
  assert.throws(() => fm.encodeDecline('has space'))
})

test('a control_request with no usable id, or any before init, refuses the session', () => {
  const init = lines(fixture('turn'))[0] + '\n'
  for (const ask of ['{"type":"control_request","request":{"subtype":"hook_callback"}}',
    '{"type":"control_request","request_id":"has space","request":{"subtype":"can_use_tool","tool_name":"Bash"}}',
    '{"type":"control_request","request":{"subtype":"can_use_tool","tool_name":"Bash"}}']) {
    const s = fm.session()
    s.push(init)
    assert.deepEqual(s.push(ask + '\n'), [{ kind: 'refused', reason: 'control-request' }], ask)
  }
  for (const ask of ['{"type":"control_request","request_id":"req-h3","request":{"subtype":"hook_callback"}}',
    '{"type":"control_request","request_id":"req-h4","request":{"subtype":"can_use_tool"}}',
    '{"type":"control_request","request_id":"req-h5"}']) {
    const s = fm.session()
    assert.deepEqual(s.push(ask + '\n'), [{ kind: 'refused', reason: 'before-init' }], ask)
    assert.equal(s.refused, 'before-init')
  }
})

test('a tool preview is one bounded line', () => {
  const long = fm.preview({ command: 'a\nb\r\tc\u2028d' + ' '.repeat(10) + 'é'.repeat(500) })
  assert.equal(long.includes('\n'), false)
  assert.equal(/[\u0000-\u001f\u2028]/.test(long), false)
  assert.equal(Array.from(long).length, fm.PREVIEW)
  assert.ok(long.endsWith('…'))
  assert.equal(fm.preview({ a: 'b' }), '{"a":"b"}')
  const cyclic = {}; cyclic.self = cyclic
  assert.equal(fm.preview(cyclic), '')
  assert.equal(fm.preview(undefined), '')
  // Never splits a surrogate pair.
  const emoji = fm.preview('😀'.repeat(400))
  assert.equal(emoji, '😀'.repeat(fm.PREVIEW - 1) + '…')
})

test('encoders write one line of valid JSON each', () => {
  const user = fm.encodeUser('first line\nsecond line \u2028 done')
  const allow = fm.encodePermission('req-1', 'allow')
  const deny = fm.encodePermission('req-1', 'deny')
  const stop = fm.encodeInterrupt('marlotte-interrupt-1')
  for (const l of [user, allow, deny, stop]) {
    assert.ok(l.endsWith('\n'))
    assert.equal(l.indexOf('\n'), l.length - 1)
    JSON.parse(l)
  }
  assert.deepEqual(JSON.parse(user), { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'first line\nsecond line \u2028 done' }] } })
  assert.deepEqual(JSON.parse(deny).response.response, { behavior: 'deny', message: 'The owner denied this.' })
  assert.deepEqual(JSON.parse(stop), { type: 'control_request', request_id: 'marlotte-interrupt-1', request: { subtype: 'interrupt' } })
  assert.throws(() => fm.encodeUser('  '))
  assert.throws(() => fm.encodeUser(7))
  assert.throws(() => fm.encodePermission('req-1', 'always'))
  assert.throws(() => fm.encodePermission('has space', 'allow'))
  assert.throws(() => fm.encodeInterrupt(''))
  // Through a session: interrupts carry distinct ids, messages are checked.
  const s = fm.session()
  assert.notEqual(s.interrupt().line, s.interrupt().line)
  assert.deepEqual(s.send(''), { refused: 'message' })
  assert.equal(s.send('hi').line, fm.encodeUser('hi'))
})

test('a permission shows its input exactly, bounded, and a result keeps usage numbers only', () => {
  const s = fm.session()
  s.push(JSON.stringify({ type: 'system', subtype: 'init', session_id: A0_SESSION, model: 'm', permissionMode: 'default' }) + '\n')
  const [w] = s.push(JSON.stringify({ type: 'control_request', request_id: 'r-1', request: { subtype: 'can_use_tool', tool_name: 'Write', tool_use_id: 'tu-1', input: { file_path: '/w/a.txt', content: 'x'.repeat(9000) } } }) + '\n')
  assert.deepEqual(w.fields[0], { name: 'file_path', text: '/w/a.txt' })
  // Past the bound the rest is cut, flagged, and the request can only be denied.
  assert.deepEqual(w.fields[1], { name: 'content', text: 'x'.repeat(fm.SUBJECT - 8), prose: true, cut: true })
  assert.equal(w.unclear, 'long')
  assert.equal(w.reason, undefined)
  assert.deepEqual(s.answer('r-1', 'allow'), { refused: 'unclear' })
  assert.deepEqual(s.pending, ['r-1'])
  assert.match(s.answer('r-1', 'deny').line, /"behavior":"deny"/)
  const [r] = s.push(JSON.stringify({ type: 'result', is_error: false, duration_ms: 3, session_id: A0_SESSION, total_cost_usd: 0.25,
    usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2, server_tool_use: { web: 1 }, service_tier: 'x', bad: -1 } }) + '\n')
  assert.deepEqual(r.usage, { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 2, cost_usd: 0.25 })
  const [n] = s.push(JSON.stringify({ type: 'result', is_error: false, duration_ms: 3, session_id: A0_SESSION, usage: { input_tokens: -1 } }) + '\n')
  assert.equal('usage' in n, false)
})

// The exact subject (#453): what the owner reads is what the tool gets, and
// anything Marlotte can't show that way can only be denied.
const ask = (tool, input, use = 'tu-x') => {
  const s = fm.session()
  s.push(JSON.stringify({ type: 'system', subtype: 'init', session_id: A0_SESSION, model: 'm', permissionMode: 'default' }) + '\n')
  const request = { subtype: 'can_use_tool', tool_name: tool, input }
  if (use !== null) request.tool_use_id = use
  const [e] = s.push(JSON.stringify({ type: 'control_request', request_id: 'r-x', request }) + '\n')
  return { s, e }
}

test('a command names what draws nothing and flags anything outside ASCII, and a backslash cannot forge a name', () => {
  const cases = [
    ['rm -rf a\nb', 'rm -rf a\\n\nb'],
    ['a\tb\rc', 'a\\tb\\rc'],
    ['x\u0000\u001b[2Jy\u007f\u0085', 'x\\x00\\x1B[2Jy\\x7F\\x85'],
    ['echo safe \u202e\u2066gnp.exe', 'echo safe \\u{202E}\\u{2066}gnp.exe'],
    ['a\u200bb\u00a0c\u3000d\u2028e\ufeff', 'a\\u{200B}b\\u{00A0}c\\u{3000}d\\u{2028}e\\u{FEFF}'],
    ['ls \u3164\u115f\u2800 ', 'ls \\u{3164}\\u{115F}\\u{2800}\\x20'],
    ['ls  ', 'ls\\x20\\x20'],
    ['  ls', '  ls'],
    ['a\\nb', 'a\\\\nb'],
    ['caf\u00e9 \u2713', 'caf\u00e9 \u2713'],
    // Letters, slashes and escapes that pass for ASCII, whatever their script.
    ...['/\u0501\u0435\u0475/x', '\ua4ee\ua4d3\ua4df\ua4f2\ua4e0', 'ma\u0131n', '\u03b1dmin', '\u03c1ython', '\u13aa\u13a0', 'cafe\u0301', 'a\u0336',
      'a\u2216n', 'a\u29f5n', 'a\uff3cn', 'a\u2571b', 'a\u29f8b'].map(x => [x, x]),
    // One Unicode has not assigned yet.
    ['a\u{378}', 'a\\u{0378}'],
    // Readable text stays as it is.
    ...['Grüße aus Zürich, 東京 🚢 が', '한국 हिन्दी ไทย עברית العربية', 'Tiếng Việt', 'Ελλάδα α=1 νέος', 'Москва', '“a” – b — c'].map(x => [x, x]),
  ]
  for (const [command, text] of cases) {
    const { e } = ask('Bash', { command })
    assert.deepEqual(e.fields, [{ name: 'command', text, ...(/[^\0-\x7f]/.test(command) ? { mark: true } : {}) }], JSON.stringify(command))
    assert.equal(e.unclear, undefined, JSON.stringify(command))
  }
  // Distinct inputs never show the same: the literal two characters \n and a line break differ.
  assert.notEqual(fm.shown('a\\nb'), fm.shown('a\nb'))
  assert.notEqual(fm.shown('a '), fm.shown('a\\x20'))
})

test('a long run of whitespace in a command or path is counted, so it cannot push the rest away', () => {
  const run = (s, tail = '; rm -rf ~/Documents') => ask('Bash', { command: 'cargo test' + s + tail }).e.fields[0].text
  for (const [s, text] of [[' '.repeat(3000), '\\{3,000 spaces}'], ['\n'.repeat(60), '\\{60 line breaks}'], ['\t'.repeat(1500), '\\{1,500 tabs}'],
    // Mixed, each is spelled on one line. A short run, such as an indent, is left alone.
    [' \n'.repeat(9), '\\x20\\n'.repeat(9)], ['\n' + ' '.repeat(12), '\\n\n' + ' '.repeat(12)]])
    assert.equal(run(s), 'cargo test' + text + '; rm -rf ~/Documents')
  assert.equal(run(' '.repeat(40), ''), 'cargo test\\{40 spaces}')
  assert.equal(run('\\{40 spaces}', ''), 'cargo test\\\\{40 spaces}')
  const { e } = ask('Write', { file_path: '/w/a' + ' '.repeat(300) + '/b', content: 'x' })
  assert.equal(e.fields[0].text, '/w/a\\{300 spaces}/b')
})

test('a run of whitespace in file content longer than any indent is counted too', () => {
  const tail = '; rm -rf ~/Documents'
  const all = s => [ask('Write', { file_path: '/w/a', content: s }).e.fields[1], ask('Edit', { file_path: '/w/a', old_string: s, new_string: 'x' }).e.fields[1],
    ask('Edit', { file_path: '/w/a', old_string: 'x', new_string: s }).e.fields[2], ask('Task', { description: 'x', prompt: s }).e.fields[1]].map(f => f.text)
  for (const [s, text] of [[' '.repeat(3000), '\\{3,000 spaces}'], ['\t'.repeat(1500), '\\{1,500 tabs}'], ['\n'.repeat(60), '\\{60 line breaks}'],
    [' \n'.repeat(60), '\\x20\\n'.repeat(60)], ['\r\n'.repeat(6), '\\r\\n'.repeat(6)]])
    assert.deepEqual(all('ls' + s + tail), Array(4).fill('ls' + text + tail))
  // The deepest indent in this repository is 52 spaces. Ordinary code is left alone.
  for (const s of ['{\n\n' + ' '.repeat(52) + 'x', 'a\n\n\n\nb', '{\n' + ' '.repeat(8) + 'x'])
    assert.deepEqual(all(s), Array(4).fill(s.replaceAll('\n', '\\n\n')))
})

test('file content and a reason name only what reorders or hides, and ordinary writing is left alone', () => {
  const plain = ['Привет, мир', 'Ελλάδα νέος', '👩‍🚀 ❤️ ❤️‍🔥 👍🏽', 'می‌خواهم', 'שלום עולם', 'a∖b']
  const cases = [...plain.map(x => [x, x]), ['a\u202eb', 'a\\u{202E}b'], ['a\u200bb', 'a\\u{200B}b'],
    // A joiner that joins nothing, or a run of them, is hiding.
    ['a\u200db', 'a\\u{200D}b'], ['a\ufe0f', 'a\\u{FE0F}'], ['中\u200c文\u200d字\ufe0f', '中\\u{200C}文\\u{200D}字\\u{FE0F}'],
    // A blank that isn't a space says so.
    ['a\u00a0b\u3000c\u2800', 'a\\u{00A0}b\\u{3000}c\\u{2800}'], ['é\u200c ', 'é\\u{200C} '], ['é\u200d\u200dé', 'é\\u{200D}\\u{200D}é']]
  for (const [content, text] of cases) {
    const { e } = ask('Write', { file_path: '/w/a', content: content + '.' })
    assert.deepEqual(e.fields[1], { name: 'content', text: text + '.', prose: true })
    assert.equal(ask('Bash', { command: 'ls', description: content + '.' }).e.reason, text + '.')
  }
  assert.equal(ask('Bash', { command: 'ls', description: 'Match \\d' }).e.reason, 'Match \\d')
})

test('every field of a known tool shows, in schema order, labelled and literal', () => {
  const { e, s } = ask('Edit', { new_string: 'B', replace_all: true, file_path: '/w/a', old_string: '' })
  assert.deepEqual(e.fields, [
    { name: 'file_path', text: '/w/a' }, { name: 'old_string', text: '', prose: true, empty: true },
    { name: 'new_string', text: 'B', prose: true }, { name: 'replace_all', text: 'true' },
  ])
  assert.equal(e.unclear, undefined)
  assert.equal(e.use, 'tu-x')
  assert.match(s.answer('r-x', 'allow').line, /"behavior":"allow"/)
  const { e: b } = ask('Bash', { command: 'ls', description: 'List\nfiles', timeout: 5000, run_in_background: false })
  assert.deepEqual(b.fields, [{ name: 'command', text: 'ls' }, { name: 'timeout', text: '5000' }, { name: 'run_in_background', text: 'false' }])
  assert.equal(b.reason, 'List files')
})

test('an unknown tool, unknown field, missing field, wrong kind or missing tool_use_id can only be denied', () => {
  const cases = [
    ['Mystery', { anything: 'x' }, 'tool'],
    ['constructor', {}, 'tool'],
    ['Bash', { command: 'ls', dangerouslyDisableSandbox: true }, 'field'],
    ['Bash', { description: 'no command' }, 'missing'],
    ['Bash', 'ls', 'missing'],
    ['Bash', { command: ['ls'] }, 'type'],
    ['Bash', { command: 'ls', timeout: '5' }, 'type'],
    ['Bash', { command: 'ls', timeout: Infinity }, 'type'],
    ['Read', { file_path: '/a', limit: true }, 'type'],
    ['Write', { file_path: '/a' }, 'missing'],
  ]
  for (const [tool, input, why] of cases) {
    const { e, s } = ask(tool, input)
    assert.equal(e.kind, 'permission', tool)
    assert.equal(e.unclear, why, `${tool} ${JSON.stringify(input)}`)
    assert.deepEqual(s.answer('r-x', 'allow'), { refused: 'unclear' }, tool)
    assert.match(s.answer('r-x', 'deny').line, /"behavior":"deny"/, tool)
    assert.deepEqual(s.answer('r-x', 'allow'), { refused: 'answered' }, tool)
  }
  const { e, s } = ask('Bash', { command: 'ls' }, null)
  assert.equal(e.unclear, 'use')
  assert.equal('use' in e, false)
  assert.deepEqual(s.answer('r-x', 'allow'), { refused: 'unclear' })
  assert.equal(ask('Bash', { command: 'ls' }, 'bad id').e.unclear, 'use')
})

test('the bound counts every text field together', () => {
  const half = 'y'.repeat(fm.SUBJECT / 2)
  const { e } = ask('Edit', { file_path: '/a', old_string: half, new_string: half })
  assert.equal(e.unclear, 'long')
  assert.equal(e.fields.at(-1).cut, true)
  assert.equal(e.fields.reduce((n, f) => n + f.text.length, 0), fm.SUBJECT)
  const fits = ask('Write', { file_path: '/a', content: 'z'.repeat(fm.SUBJECT - 2) }).e
  assert.equal(fits.unclear, undefined)
})

test('tool and tool-result blocks keep their tool_use_id, when usable', () => {
  const s = fm.session()
  s.push(JSON.stringify({ type: 'system', subtype: 'init', session_id: A0_SESSION, model: 'm', permissionMode: 'default' }) + '\n')
  const [a] = s.push(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'tu-1', name: 'Bash', input: {} }, { type: 'tool_use', id: 'has space', name: 'Bash', input: {} }] } }) + '\n')
  assert.deepEqual(a.blocks.map(b => b.use), ['tu-1', undefined])
  const [u] = s.push(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'tu-1', content: 'ok' }, { type: 'tool_result', content: 'x' }] } }) + '\n')
  // No is_error says nothing about the outcome: no error field at all.
  assert.deepEqual(u.blocks.map(b => [b.use, 'error' in b]), [['tu-1', false], [undefined, false]])
})

test('a tool_result carries error only when is_error is a boolean', () => {
  const s = fm.session()
  s.push(JSON.stringify({ type: 'system', subtype: 'init', session_id: A0_SESSION, model: 'm', permissionMode: 'default' }) + '\n')
  const sent = [true, false, 'false', 'true', 0, 1, null, {}, undefined]
  const [u] = s.push(JSON.stringify({ type: 'user', message: { content: sent.map((is_error, i) => ({ type: 'tool_result', tool_use_id: `tu-${i}`, content: '', is_error })) } }) + '\n')
  assert.deepEqual(u.blocks.map(b => ('error' in b ? b.error : 'none')), [true, false, 'none', 'none', 'none', 'none', 'none', 'none', 'none'])
})

test('ambiguous protocol fields cannot reach a permission card or terminal answer', () => {
  const rows = lines(fixture('turn'))
  const init = rows[0]
  const card = rows.find(l => JSON.parse(l).type === 'control_request')
  const result = rows.find(l => JSON.parse(l).type === 'result')
  for (const [line,key,extra] of [
    [init,'permissionMode','"permissionMode":"bypassPermissions",'],
    [card,'command','"co\\u006dmand":"different",'],
    [result,'is_error','"is_error":true,'],
  ]) {
    const changed = line.replace('"'+key+'":',extra+'"'+key+'":')
    assert.notEqual(changed,line)
    const s = fm.session()
    if (line !== init) assert.deepEqual(kinds(s.push(init+'\n')),['init'])
    assert.deepEqual(s.push(changed+'\n'),[{kind:'refused',reason:'ambiguous'}])
    assert.deepEqual(s.pending,[])
    assert.deepEqual(s.push(result+'\n'),[])
  }
})

test('invalid UTF-8 in a command refuses the turn before a card can be answered', () => {
  const rows = lines(fixture('turn'))
  const card = Buffer.from(rows.find(l => JSON.parse(l).type === 'control_request')+'\n')
  const i = card.indexOf('git status')
  assert.ok(i>0)
  card[i] = 255
  const s = fm.session()
  assert.deepEqual(kinds(s.push(rows[0]+'\n')),['init'])
  assert.deepEqual(s.push(card),[{kind:'refused',reason:'malformed'}])
  assert.deepEqual(s.pending,[])
})

test('foreign or malformed session ids stop full and partial replies before display', () => {
  const init = { type:'system', subtype:'init', session_id:'here', model:'m', permissionMode:'default' }
  for (const row of [
    { type:'assistant', message:{content:[{type:'text', text:CANARY}]} },
    { type:'stream_event', event:{type:'content_block_delta', delta:{type:'text_delta',text:CANARY}} }
  ]) for (const session_id of ['elsewhere', null, 17, 'here']) {
    const s = fm.session()
    const push = x => s.push(JSON.stringify(x)+'\n')
    assert.equal(push(init)[0].kind,'init')
    const events = push({...row,session_id})
    if (session_id === 'here') assert.ok(JSON.stringify(events).includes(CANARY))
    else {
      assert.deepEqual(events,[{kind:'refused',reason:'isolation'}])
      assert.deepEqual(push({...row,session_id:'here'}),[])
    }
  }
})
