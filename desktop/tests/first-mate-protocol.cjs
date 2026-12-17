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
    'assistant', 'permission', 'unsupported', 'assistant', 'result'])
  assert.deepEqual(events[0], { kind: 'init', session: '00000000-0000-4000-8000-000000000001', model: 'example-model', mode: 'default' })
  assert.equal(events[3].text + events[4].text, 'Checking the café branch — ✓ next.')
  assert.deepEqual(events[6].blocks, [
    { kind: 'text', text: 'Checking the café branch — ✓ next.' },
    { kind: 'tool', name: 'Bash', preview: `{"command":"git status --short # ${CANARY}","description":"Show status"}` },
  ])
  assert.equal(events[6].omitted, 1)
  assert.deepEqual(events[7], { kind: 'permission', id: 'req-example-1', tool: 'Bash',
    preview: `{"command":"git status --short # ${CANARY}","description":"Show status"}` })
  assert.deepEqual(events[10], { kind: 'result', session: '00000000-0000-4000-8000-000000000001', error: false, duration: 1234 })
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
        if (k === 'preview') previews.push(x)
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
    init: ['kind', 'session', 'model', 'mode'], delta: ['kind', 'text'], assistant: ['kind', 'blocks', 'omitted'],
    permission: ['kind', 'id', 'tool', 'preview'], result: ['kind', 'session', 'error', 'duration', 'beforeInit'],
    unsupported: ['kind', 'reason', 'type'], refused: ['kind', 'reason', 'id'],
  }
  const names = fs.readdirSync(join(__dirname, 'fixtures', 'first-mate')).map(f => f.replace(/\.jsonl$/, ''))
  for (const name of names) {
    for (const e of run(fixture(name)).events) {
      assert.ok(Object.keys(e).every(k => allowed[e.kind].includes(k)), `${name}: ${JSON.stringify(e)}`)
      for (const b of e.blocks ?? []) {
        assert.ok(Object.keys(b).every(k => ['kind', 'text', 'name', 'preview'].includes(k)))
        assert.ok(Object.values(b).every(v => typeof v === 'string'))
      }
      for (const [k, v] of Object.entries(e)) if (k !== 'blocks') assert.notEqual(typeof v, 'object', `${name}.${k}`)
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
  assert.ok(events[1].preview.includes('first'))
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

test('a result before init is flagged', () => {
  const { events } = run(fixture('result-before-init'))
  assert.deepEqual(events, [{ kind: 'result', session: '00000000-0000-4000-8000-000000000004', error: true, duration: 5, beforeInit: true }])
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
    { kind: 'unsupported', reason: 'unknown', type: 'control_request' },
    { kind: 'unsupported', reason: 'stream-event', type: 'stream_event' },
  ])
  assert.deepEqual(s.pending, [])
  // A malformed line in the stream does not end it.
  assert.deepEqual(kinds(s.push('{not json\n{"type":"result","is_error":false,"session_id":"s"}\n')), ['unsupported', 'result'])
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
