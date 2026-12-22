'use strict'
// node --test desktop/tests/text-connector.cjs. The disabled text-only
// connector against synthetic streams. Nothing is spawned but /usr/bin/true,
// which the supervisor must refuse to reach.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const crew = require('../crew-supervisor.cjs')
const { connector, MAX_MESSAGE, MAX_ANSWER, MAX_OUTPUT } = require('../text-connector.cjs')

const work = '/fixture/empty'
const TEXT = 'Synthetic answer'
const init = { type: 'system', subtype: 'init', session_id: 'fixture', permissionMode: 'default', model: 'fixture',
  cwd: work, apiKeySource: 'none', tools: [], mcp_servers: [], plugins: [] }
const says = (text = TEXT, extra) => ({ type: 'assistant', session_id: 'fixture', message: { content: [{ type: 'text', text }] }, ...extra })
const blocks = (...content) => ({ type: 'assistant', session_id: 'fixture', message: { content } })
const result = (text = TEXT, extra) => ({ type: 'result', subtype: 'success', is_error: false, session_id: 'fixture', result: text, ...extra })
const wire = rows => rows.map(row => JSON.stringify(row) + '\n').join('')
const push = (s, ...rows) => s.push(wire(rows))
const sent = () => {
  const s = connector.session({ isolatedWorktree: work })
  assert.ok(s.send('Synthetic message').line)
  return s
}
const refusal = events => events.at(-1)?.kind === 'refused' ? events.at(-1).reason : undefined
// Refused for `reason`, silent afterwards, and with no answer to give.
function refuses(reason, s, events) {
  assert.equal(refusal(events), reason)
  assert.equal(s.refused, reason)
  assert.deepEqual(push(s, init, says(), result()), [])
  assert.deepEqual(s.end({ code: 0, signal: null }), [])
  assert.equal(s.send('again').refused, 'session')
  for (const e of events) assert.equal(s.takeFinal(e), undefined)
}

test('one message and one matching answer, given once and only after a clean end', () => {
  const s = connector.session({ isolatedWorktree: work })
  assert.deepEqual(s.open(), [])
  assert.deepEqual(JSON.parse(s.send('Synthetic message').line),
    { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Synthetic message' }] } })
  assert.equal(s.send('second').refused, 'sent')
  const events = push(s, init, says(), result())
  assert.deepEqual(events.map(e => e.kind), ['init', 'result'])
  assert.equal(JSON.stringify(events).includes(TEXT), false)
  assert.equal(s.takeFinal(events[1]), undefined)
  assert.deepEqual(s.end({ code: 0, signal: null }), [])
  assert.equal(s.takeFinal({ ...events[1] }), undefined)
  assert.equal(s.takeFinal(events[1]), TEXT)
  assert.equal(s.takeFinal(events[1]), undefined)
  assert.deepEqual(s.pending, [])
})

test('the stream may be split at any byte', () => {
  const s = sent(), text = 'é 漢 😀', out = []
  for (const byte of Buffer.from(wire([init, says(text), result(text)]))) out.push(...s.push(Buffer.from([byte])))
  assert.deepEqual(s.end({ code: 0, signal: null }), [])
  assert.equal(s.takeFinal(out.at(-1)), text)
})

test('init must prove no tool, server, plugin or API key, in the given folder', () => {
  for (const change of [{ tools: ['Read'] }, { tools: undefined }, { mcp_servers: [{}] }, { mcp_servers: undefined },
    { plugins: [{ name: 'cc-plugin-example' }] }, { plugins: undefined }, { apiKeySource: 'ANTHROPIC_API_KEY' },
    { apiKeySource: undefined }, { cwd: work + '/other' }, { cwd: undefined }]) {
    const s = sent()
    refuses('isolation', s, push(s, { ...init, ...change }, says(), result()))
  }
  for (const [reason, change] of [['init', { session_id: undefined }], ['init', { permissionMode: undefined }],
    ['mode', { permissionMode: 'bypassPermissions' }], ['mode', { permissionMode: 'auto' }]]) {
    const s = sent()
    refuses(reason, s, push(s, { ...init, ...change }, says(), result()))
  }
})

test('tools and control messages end the session at any point, and are never answered', () => {
  const control = [
    { type: 'control_request', request_id: 'q', request: { subtype: 'can_use_tool', tool_name: 'Read', input: {} } },
    { type: 'control_request', request_id: 'q', request: { subtype: 'hook_callback' } }, { type: 'control_request' },
    { type: 'control_response', response: { subtype: 'success', request_id: 'q' } },
    { type: 'control_cancel_request', request_id: 'q' }]
  for (const row of control) for (const before of [[], [init], [init, says()]]) {
    const s = sent()
    push(s, ...before)
    const events = push(s, row)
    refuses('control', s, events)
    assert.deepEqual(events, [{ kind: 'refused', reason: 'control' }])
    assert.deepEqual(s.pending, [])
    assert.equal(s.answer('q', 'allow').line, undefined)
  }
  const use = { type: 'tool_use', id: 't', name: 'Read', input: {} }
  for (const row of [blocks(use), blocks({ type: 'text', text: TEXT }, use), blocks({ type: 'server_tool_use' }),
    { type: 'user', session_id: 'fixture', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: '' }] } }]) {
    const s = sent()
    refuses('tool', s, push(s, init, row, result()))
  }
})

test('exactly one usable text answer from this session', () => {
  for (const row of [blocks(), blocks({ type: 'text', text: TEXT }, { type: 'text', text: TEXT }), blocks({ type: 'thinking', thinking: '' }), blocks({ type: 'text', text: TEXT }, { type: 'thinking', thinking: '' }),
    says(' \n'), says('a\0b'), says('a\uFFFD'), says('\ud800'), says('x'.repeat(MAX_ANSWER + 1)), says('é'.repeat(MAX_ANSWER / 2) + 'x'),
    says(TEXT, { session_id: 'other' }), says(TEXT, { session_id: undefined }), says(TEXT, { parent_tool_use_id: 't' }),
    says(TEXT, { aborted: true }), { type: 'assistant', session_id: 'fixture' }]) {
    const s = sent()
    refuses('content', s, push(s, init, row, result()))
  }
  const s = sent()
  refuses('content', s, push(s, init, says(), says(), result()))
})

test('the result must match the session and the answer', () => {
  for (const row of [result('Another answer'), result(TEXT + ' '), result(TEXT, { result: undefined }), result(TEXT, { session_id: 'other' }),
    result(TEXT, { subtype: 'error_during_execution' }), result(TEXT, { is_error: undefined })]) {
    const s = sent()
    refuses('terminal', s, push(s, init, says(), row))
  }
  const s = sent()
  refuses('terminal', s, push(s, init, result()))
})

test('an answer or a success that its own metadata contradicts is refused, at the top or nested', () => {
  const bad = [{ stop_reason: 'max_tokens' }, { stop_reason: 'tool_use' }, { stop_reason: 'pause_turn' }, { stop_reason: 'refusal' },
    { stop_reason: 'unheard_of' }, { stop_reason: '' }, { terminal_reason: 'aborted_streaming' }, { terminal_reason: 'max_turns' },
    { aborted: true }, { aborted: 'true' }, { error: 'rate_limit' }, { errors: ['x'] }, { errors: {} },
    { permission_denials: [{ tool_name: 'Read' }] }, { parent_tool_use_id: 't' }]
  const text = { content: [{ type: 'text', text: TEXT }] }
  for (const extra of bad) {
    for (const row of [says(TEXT, extra), says(TEXT, { message: { ...text, ...extra } }), says(TEXT, { message: { ...text, meta: [extra] } })]) {
      const s = sent()
      refuses('content', s, push(s, init, row, result()))
    }
    for (const row of [result(TEXT, extra), result(TEXT, { message: extra }), result(TEXT, { meta: [{ inner: extra }] })]) {
      const s = sent()
      refuses('terminal', s, push(s, init, says(), row))
    }
  }
  for (const nested of [says(TEXT, { is_error: true }), says(TEXT, { message: { ...text, is_error: true } })]) {
    const s = sent()
    refuses('content', s, push(s, init, nested, result()))
  }
  const s = sent()
  refuses('terminal', s, push(s, init, says(), result(TEXT, { message: { is_error: true } })))

  // What a whole answer says about itself is accepted.
  const plain = { stop_reason: 'end_turn', aborted: false, parent_tool_use_id: null }
  const fine = sent()
  const events = push(fine, init, says(TEXT, { ...plain, message: { ...text, stop_reason: null } }),
    result(TEXT, { ...plain, terminal_reason: 'completed', errors: [], permission_denials: [], permissionMode: 'default' }))
  assert.deepEqual(fine.end({ code: 0, signal: null }), [])
  assert.equal(fine.takeFinal(events.at(-1)), TEXT)
})

test('no row may name another permission mode, at the top or nested, even a failed result', () => {
  const failed = extra => result(TEXT, { is_error: true, subtype: 'error_during_execution', ...extra })
  for (const extra of [{ permissionMode: 'bypassPermissions' }, { permission_mode: 'bypassPermissions' }, { permissionMode: 'auto' }, { permissionMode: 1 }]) {
    for (const rows of [[{ ...init, meta: extra }], [init, says(TEXT, extra)], [init, says(TEXT, { message: { content: [{ type: 'text', text: TEXT }], ...extra } })],
      [init, says(), result(TEXT, extra)], [init, says(), result(TEXT, { message: extra })], [init, says(), failed(extra)], [init, failed({ meta: [extra] })]]) {
      const s = sent()
      refuses('mode', s, push(s, ...rows))
    }
  }
})

test('a row nested as deep as the output cap allows is read without failing', () => {
  const deep = 50000, s = sent()
  push(s, init, says())
  const row = JSON.stringify(result(TEXT, { meta: 0 })).replace('"meta":0', `"meta":${'['.repeat(deep)}{"aborted":true}${']'.repeat(deep)}`)
  refuses('terminal', s, s.push(row + '\n'))
})

test('any byte before the message is refused at once, not completed after it', () => {
  const row = Buffer.from(wire([init]))
  for (const cut of [1, row.length >> 1, row.length - 1, row.length]) {
    const s = connector.session({ isolatedWorktree: work })
    const events = s.push(row.subarray(0, cut))
    assert.equal(refusal(events), 'outside-turn')
    assert.deepEqual(s.send('Synthetic message'), { refused: 'session' })
    assert.deepEqual(s.push(row.subarray(cut)), [])
    refuses('outside-turn', s, events)
  }
  for (const chunk of ['\n', ' ']) assert.equal(refusal(connector.session({ isolatedWorktree: work }).push(chunk)), 'outside-turn')
  const s = connector.session({ isolatedWorktree: work })
  assert.deepEqual(s.push(''), [])
  assert.ok(s.send('Synthetic message').line)
})

test('rows out of order, repeated or unknown are refused', () => {
  for (const [reason, ...rows] of [['before-init', says()], ['before-init', result()], ['init', init, init], ['init', init, says(), init],
    ['after-result', init, says(), result(), result()], ['after-result', init, says(), result(), init],
    ['unexpected', init, { type: 'rate_limit_event' }], ['unexpected', init, { type: 'stream_event', event: {} }],
    ['unexpected', init, { type: 'system', subtype: 'status', permissionMode: 'default' }],
    ['mode', init, { type: 'system', subtype: 'status', permissionMode: 'auto' }], ['unexpected', {}],
    ['malformed', []], ['malformed', null]]) {
    const s = sent()
    refuses(reason, s, push(s, ...rows))
  }
  const s = sent()
  refuses('malformed', s, s.push('{not json}\n'))
})

test('output and message are capped', () => {
  const line = sent()
  refuses('oversized', line, line.push(Buffer.alloc(MAX_OUTPUT + 1, 0x20)))
  const total = sent()
  push(total, init)
  let events = []
  for (let i = 0; i <= MAX_OUTPUT / 1024 && !events.length; i++) events = total.push(' '.repeat(1023) + '\n')
  refuses('oversized', total, events)

  // The longest answer fits even when every byte of it is escaped.
  const text = '\u0001'.repeat(MAX_ANSWER - 1) + 'x', full = sent()
  events = push(full, init, says(text), result(text))
  full.end({ code: 0, signal: null })
  assert.equal(full.takeFinal(events.at(-1)), text)

  for (const bad of ['', ' \n', undefined, 'a\0b', '\ud800', 'x'.repeat(MAX_MESSAGE + 1)]) {
    const s = connector.session({ isolatedWorktree: work })
    assert.deepEqual(s.send(bad), { refused: 'message' })
    assert.ok(s.send('x'.repeat(MAX_MESSAGE)).line)
  }
})

test('an answer needs a clean end', () => {
  const finished = () => { const s = sent(); return [s, push(s, init, says(), result())] }
  for (const how of [{ code: 1, signal: null }, { code: null, signal: 'SIGTERM' }, { code: 0, signal: 'SIGKILL' }, {}, undefined]) {
    const [s, events] = finished()
    assert.deepEqual(s.end(how), [{ kind: 'refused', reason: 'exit' }])
    assert.equal(s.takeFinal(events.at(-1)), undefined)
  }
  for (const rows of [[], [init], [init, says()]]) {
    const s = sent()
    push(s, ...rows)
    assert.deepEqual(s.end({ code: 0, signal: null }), [{ kind: 'refused', reason: 'incomplete' }])
  }
  const [partial, events] = finished()
  assert.deepEqual(partial.push('{"type"'), [])
  assert.deepEqual(partial.end({ code: 0, signal: null }), [{ kind: 'refused', reason: 'incomplete' }])
  assert.equal(partial.takeFinal(events.at(-1)), undefined)

  const [late, done] = finished()
  late.end({ code: 0, signal: null })
  assert.equal(refusal(late.push('x')), 'after-result')
  assert.equal(late.takeFinal(done.at(-1)), undefined)
})

test('a failed result and an interrupted message have no answer', () => {
  for (const rows of [[], [says()]]) {
    const s = sent()
    const events = push(s, init, ...rows, result(TEXT, { is_error: true, subtype: 'error_during_execution' }))
    assert.equal(events.at(-1).outcome, 'failed')
    assert.deepEqual(s.end({ code: 0, signal: null }), [])
    assert.equal(s.takeFinal(events.at(-1)), undefined)
  }
  const s = sent()
  assert.deepEqual(s.interrupt(), { refused: 'unsupported' })
  const events = push(s, init, says(), result())
  s.end({ code: 0, signal: null })
  assert.equal(s.takeFinal(events.at(-1)), undefined)
})

test('it meets the session contract and takes no resume', () => {
  const s = connector.session({ isolatedWorktree: work })
  for (const name of ['open', 'push', 'send', 'answer', 'decline', 'interrupt', 'expire', 'takeFinal', 'end']) assert.equal(typeof s[name], 'function', name)
  assert.deepEqual(s.expire(), [])
  assert.equal(JSON.parse(s.decline('q')).response.subtype, 'error')
  const reason = r => e => e instanceof crew.Refused && e.reason === r
  assert.throws(() => connector.session({ isolatedWorktree: work, resume: 'x' }), reason('resume'))
  for (const isolatedWorktree of [undefined, 'relative']) assert.throws(() => connector.session({ isolatedWorktree }), reason('worktree'))
})

test('it is disabled: the supervisor refuses before any folder, lock or spawn', () => {
  let spawned = 0
  const o = { connector, binary: '/usr/bin/true', path: '/usr/bin:/bin', role: 'first-mate',
    get fleetHome() { assert.fail('the Engine home was read') }, spawn() { spawned += 1 } }
  const refused = e => e instanceof crew.Refused && e.reason === 'disabled'
  assert.throws(() => crew.preflight(o), refused)
  assert.throws(() => connector.plan({}, {}), refused)
  assert.equal(spawned, 0)
})

test('the proposal specification fixes its tool-free arguments and binds init to the checked directory', () => {
  const { proposalSpec } = require('../text-connector.cjs')
  const spec = proposalSpec({cwd:work, argv:['--tools','Bash'], task:'private'})
  assert.ok(Object.isFrozen(spec) && Object.isFrozen(spec.argv))
  assert.deepEqual(spec.argv, [
    '--print','--input-format','stream-json','--output-format','stream-json','--verbose',
    '--no-session-persistence','--restricted','--safe-mode','--strict-mcp-config',
    '--mcp-config','{"mcpServers":{}}',
    '--disable-slash-commands','--tools','','--permission-mode','default',
  ])
  assert.ok(spec.stream.send('synthetic').line)
  assert.equal(refusal(spec.stream.push(wire([{...init,cwd:work+'/different'}]))),'isolation')
  assert.throws(()=>proposalSpec({cwd:'relative'}),{reason:'worktree'})
})

test('nothing in the app or its packager names it, and it reaches no file, process or network', () => {
  const desktop = join(__dirname, '..')
  const files = fs.readdirSync(desktop, { recursive: true, withFileTypes: true })
    .filter(e => e.isFile() && /\.(cjs|mjs|js|ts|tsx|json|html)$/.test(e.name))
    .map(e => join(e.parentPath, e.name))
    .filter(f => !/\/(node_modules|tests)\//.test(f.slice(desktop.length)) && f !== join(desktop, 'text-connector.cjs'))
  assert.ok(files.some(f => f.endsWith('/package.mjs')) && files.some(f => f.endsWith('/crew-host.cjs')))
  assert.deepEqual(files.filter(f => fs.readFileSync(f, 'utf8').includes('text-connector')), [])
  const source = fs.readFileSync(join(desktop, 'text-connector.cjs'), 'utf8')
  assert.deepEqual([...source.matchAll(/require\('([^']+)'\)/g)].map(m => m[1]),
    ['node:path', './first-mate-protocol.cjs', './crew-supervisor.cjs'])
})

test('duplicate fields cannot hide tools, mode changes or an unsuccessful outcome', () => {
  const raw = wire([init, says(), result()])
  for (const [field, extra] of [
    ['"tools":', '"tools":["Write"],'],
    ['"content":', '"content":[{"type":"tool_use"}],'],
    ['"is_error":', '"is_\\u0065rror":true,'],
    ['"permissionMode":', '"permissionMode":"bypassPermissions",'],
    ['"result":', '"result":"different",'],
  ]) {
    const s = sent()
    assert.ok(raw.includes(field))
    refuses('malformed', s, s.push(raw.replace(field,extra+field)))
  }
  const s = sent()
  const answer = 'Quoted JSON {"x":1,"x":2} and path C:\\data'
  const out = push(s,init,says(answer),result(answer))
  assert.deepEqual(s.end({code:0}),[])
  assert.equal(s.takeFinal(out.at(-1)),answer)
})

test('invalid UTF-8 anywhere in the response invalidates the observation', () => {
  const s = sent()
  const data = Buffer.from(wire([init,says(),result()]))
  data[data.indexOf('"model":"fixture"') + 9] = 255
  refuses('malformed',s,s.push(data))
})
