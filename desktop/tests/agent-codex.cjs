'use strict'
// Codex behind the boundary, against fakes/own-codex.cjs. With CODEX_REAL=1 the tests not marked `only the stand-in`
// run the Codex installed on this Mac, kept from everything but this Mac and with a stand-in for its model, so no
// account is used (fakes/codex-offline.cjs).
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const { place, start, clean, wait, real } = require('./fakes/codex-run.cjs')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { png, note } = require('./fakes/report-notes.cjs')
const { launch } = require('../agents/codex/launch.cjs'), { agents } = require('../agents/index.cjs')
const alone = real ? { skip: 'only the stand-in does this' } : {}
after(clean)
const open = async (world, options) => { const c = await start(place(world), options); assert.equal(c.opened.refused, undefined, JSON.stringify(c.opened)); return c }

test('a conversation starts, is told its role, and a reply is written as it comes', async () => {
  const c = await open()
  assert.match(c.opened.session, /^[0-9a-f-]{36}$/)
  assert.equal(c.opened.folder, c.at.folder)
  const { ok, id } = await c.say('hello there')
  assert.equal(ok, true)
  assert.equal((await c.next('began')).id, id)
  const said = await c.next('said'), writing = c.of('writing')
  assert.ok(writing.length > 1)
  assert.equal(writing.map(w => w.text).join(''), said.text)
  assert.ok(writing.every(w => w.id === said.id))
  assert.match(said.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.deepEqual(await c.next('turn'), { kind: 'turn', how: 'answered', did: true })
  if (!real) assert.equal(c.at.rows('heard.jsonl').find(r => r.method === 'thread/start').params.developerInstructions, 'YOU-ARE-THE-ENGINEER')
  assert.equal(await c.close(), 0)
})

test('what can be chosen comes from Codex, and holds from the next turn', alone, async () => {
  const c = await open(undefined, { mode: 'edit', model: 'gone-model', thinking: 'high' }), { can } = c.opened
  assert.deepEqual([can.mode, can.model, can.thinking], ['edit', 'gpt-6.2-sol', 'high'])
  assert.deepEqual(can.modes.map(m => m.value), ['ask', 'edit', 'plan', 'auto'])
  assert.deepEqual(can.models[1].thinking.map(t => t.value), ['low', 'medium'])
  // This model has no `high`.
  assert.equal(c.it.choose('model', 'gpt-6.1-terra').can.thinking, 'medium')
  c.it.choose('mode', 'plan')
  for (const bad of [['mode', 'full'], ['model', 'other'], ['thinking', 'high'], ['folder', '/']]) assert.throws(() => c.it.choose(...bad), /Unavailable/)
  await c.say('hello'); await c.next('turn')
  const turn = () => c.at.rows('heard.jsonl').filter(r => r.method === 'turn/start').at(-1).params
  assert.deepEqual([turn().permissions, turn().approvalPolicy, turn().approvalsReviewer, turn().collaborationMode], [c.how.permissions.read, 'on-request', 'user', { mode: 'plan', settings: { model: 'gpt-6.1-terra', reasoning_effort: 'medium', developer_instructions: null } }])
  await c.say('slow'); await c.next('writing')
  assert.equal(c.it.choose('mode', 'auto').next, true)
  await c.next('turn')
  for (const [mode, permissions, policy, who] of [['ask', c.how.permissions.work, 'untrusted', 'user'], ['edit', c.how.permissions.work, 'on-request', 'user'], ['auto', c.how.permissions.work, 'on-request', 'auto_review']]) {
    c.it.choose('mode', mode)
    await c.say('hello'); await c.next('turn')
    assert.deepEqual([turn().permissions, turn().approvalPolicy, turn().approvalsReviewer, turn().collaborationMode.mode], [permissions, policy, who, 'default'])
  }
})

test('a message said while it works joins the turn, and stop ends it', async () => {
  const c = await open()
  await c.say('slow'); await c.next('writing')
  const second = await c.say('and this')
  assert.equal(second.ok, true)
  await c.next('began', e => e.id === second.id)
  await c.next('turn')
  if (!real) assert.equal(c.at.rows('heard.jsonl').filter(r => r.method === 'turn/start').length, 1)
  await c.say('slow'); await c.next('writing')
  assert.deepEqual(await c.it.stop(), { ok: true })
  assert.equal((await c.next('turn')).how, 'stopped')
  assert.deepEqual(await c.it.stop(), { refused: 'state' })
  // It is there to be spoken to again.
  await c.say('hello'); assert.equal((await c.next('turn')).how, 'answered')
})

test('a message given to a turn that was stopped before reading it is said to be unread', alone, async () => {
  const c = await open(), { id } = await c.say('unheard')
  await c.it.stop()
  await c.next('turn')
  assert.equal((await c.next('unread')).id, id)
  assert.equal(c.of('began').length, 0)
})

test('a lost reply is looked up in the record and never sent again', alone, async () => {
  const c = await open({ mute: ['turn/start'] }), { id, ok } = await c.say('hello')
  assert.equal(ok, true)
  assert.equal((await c.next('began')).id, id)
  assert.equal(c.at.rows('heard.jsonl').filter(r => r.method === 'turn/start').length, 1)
  // Its record can't be read either: nobody can tell, and that is what is said.
  c.at.set({ mute: ['turn/start', 'thread/turns/list'] })
  const other = c.it.send({ id: 'lost', text: 'unheard' })
  assert.deepEqual(await other, { unsure: true })
  assert.equal(c.at.rows('heard.jsonl').filter(r => r.method === 'turn/start').length, 2)
})

test('a message Codex refuses was not given, and one it was too busy to read is asked again', alone, async () => {
  const c = await open({ fails: { 'turn/start': { code: -32600, message: 'No.' } } })
  assert.deepEqual(await c.it.send({ id: 'a', text: 'hello' }), { refused: 'failed', said: 'No.' })
  c.at.set({ fails: { 'turn/start': { code: -32001, message: 'Server overloaded; retry later.', times: 3 } } })
  assert.equal((await c.say('hello')).ok, true)
  await c.next('turn')
  assert.equal(c.of('began').length, 1)
})

test('a crash in a turn leaves what it had, says what isn’t known, and the session goes on', alone, async () => {
  const c = await open(), first = await c.say('die')
  await c.over
  assert.equal(c.of('began')[0].id, first.id)
  assert.deepEqual(await c.it.send({ id: 'x', text: 'hello' }), { refused: 'ended' })
  const again = await start(c.at, { session: c.opened.session })
  assert.equal(again.opened.session, c.opened.session)
  assert.deepEqual(await again.it.fates([first.id, 'x']), { [first.id]: 'stopped', x: 'never' })
  await again.say('hello'); assert.equal((await again.next('turn')).how, 'answered')
})

test('a message on its way when the program ends is unsure', alone, async () => {
  const c = await open({ mute: ['turn/start'] }, { wait: 5000 }), going = c.it.send({ id: 'z', text: 'unheard' })
  await wait(80); await c.kill()
  assert.deepEqual(await going, { unsure: true })
  assert.deepEqual(c.of('unsure').map(e => e.id), ['z'])
})

test('going back: one that is gone, one still running elsewhere, and what was said before', async () => {
  const c = await open(), { id } = await c.say('hello')
  const said = await c.next('said'); await c.next('turn')
  if (!real) assert.equal((await start(c.at, { session: c.opened.session })).opened.refused, 'still-running')
  await c.close()
  const back = await start(c.at, { session: c.opened.session }), [turn] = await back.it.record()
  assert.equal(turn.how, 'answered')
  assert.deepEqual(turn.rows.map(({ at, ...r }) => r), [{ kind: 'you', id }, { kind: 'said', id: said.id, text: said.text }])
  assert.equal((await start(c.at, { session: '01a2a827-aa46-7d22-abca-43e930afb474' })).opened.refused, 'gone')
})

// ---- What it asks ----
const asked = async c => { const { ask, action, card } = await c.next('asks'); return { ask, action, ...card } }
const asking = async (text, options, world) => { const c = await open(world, options); await c.say(text); return { c, card: await asked(c) } }

test('a command waits for the person, and each answer does what its words say', async () => {
  const { c, card } = await asking('run uname -a')
  assert.deepEqual([card.kind, card.command], ['command', 'uname -a'])
  assert.deepEqual(card.always[0], { value: 'session', words: 'Allow this command until this session ends' })
  if (!real) assert.equal(card.always[1].words, 'Always allow commands that start with “uname -a”, in every project')
  assert.equal(card.action.kind, 'run')
  c.it.answer(card.ask, { how: 'session' })
  const did = await c.next('did')
  assert.equal(did.action.use, card.use)
  assert.ok(did.action.output)
  await c.next('turn')
  await c.say('run uname -a'); await c.next('turn')
  assert.equal(c.of('asks').length, 1)
  assert.deepEqual(c.it.answer(card.ask, { how: 'allow' }), { refused: 'state' })
})

test('no is no, with the person’s reason told in the same turn', async () => {
  const { c, card } = await asking('run touch no.txt')
  assert.throws(() => c.it.answer(card.ask, { how: 'forever' }), /Unavailable/)
  c.it.answer(card.ask, { how: 'deny', said: 'Not now' })
  assert.equal((await c.next('did')).action.declined, true)
  await c.next('turn')
  assert.equal(require('node:fs').existsSync(c.at.folder + '/no.txt'), false)
  if (!real) assert.match(c.at.rows('heard.jsonl').find(r => r.method === 'turn/steer').params.input[0].text, /said no.*Not now/s)
})

test('the lasting answers are offered only where they are what Codex would do', alone, async () => {
  const { c, card } = await asking('run git push')
  c.it.answer(card.ask, { how: 'rule' }); await c.next('turn')
  const answers = () => c.at.rows('heard.jsonl').filter(r => r.result?.decision).map(r => r.result.decision)
  assert.deepEqual(answers()[0], { acceptWithExecpolicyAmendment: { execpolicy_amendment: ['git', 'push'] } })
  await c.say('site')
  const site = await asked(c)
  assert.deepEqual(site.always.map(a => a.words), ['Allow example.com until this session ends', 'Always allow example.com, in every project'])
  c.it.answer(site.ask, { how: 'rule' }); await c.next('turn')
  assert.equal(answers()[1].applyNetworkPolicyAmendment.network_policy_amendment.host, 'example.com')
  await c.say('human')
  const human = await asked(c)
  assert.deepEqual(human.always, [])
  assert.throws(() => c.it.answer(human.ask, { how: 'session' }), /Unavailable/)
  c.it.answer(human.ask, { how: 'allow' }); await c.next('turn')
})

test('a change to a file is shown before it is allowed', async () => {
  const { c, card } = await asking('patch new.txt')
  const [file] = card.action.files
  assert.deepEqual([file.path, file.change, file.diff.trim()], [c.at.folder + '/new.txt', 'add', 'hello'])
  c.it.answer(card.ask, { how: 'allow' }); await c.next('did'); await c.next('turn')
  assert.equal(require('node:fs').readFileSync(file.path, 'utf8'), 'hello\n')
})

test('a question, more reach, and a server of theirs', alone, async () => {
  const { c, card } = await asking('ask')
  assert.deepEqual(card.questions, [{ question: 'Which colour?', header: 'Colour', options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] }])
  c.it.answer(card.ask, { how: 'allow', answers: { 'Which colour?': 'Green' } })
  assert.equal((await c.next('said')).text, 'You said Green'); await c.next('turn')
  await c.say('reach')
  const reach = await asked(c)
  assert.deepEqual([reach.wants, reach.why], [['Change /tmp/there', 'Use the network'], 'To read it'])
  c.it.answer(reach.ask, { how: 'deny' })
  assert.equal((await c.next('said')).text, '{"permissions":{}}'); await c.next('turn')
  await c.say('server')
  const server = await asked(c)
  assert.deepEqual([server.server, server.why], ['theirs', 'Go on?'])
  c.it.answer(server.ask, { how: 'deny' })
  assert.equal((await c.next('said')).text, 'decline'); await c.next('turn')
})

test('what Marlotte can’t show is told no, and the person is told', alone, async () => {
  const c = await open()
  await c.say('ask secret'); assert.match((await c.next('note')).said, /secret/); await c.next('turn')
  await c.say('server page'); assert.match((await c.next('note')).said, /theirs/); await c.next('turn')
  await c.say('odd'); assert.equal((await c.next('said')).text, 'Still here.'); await c.next('turn')
  for (let i = 0; i < 80 && !c.at.rows('heard.jsonl').some(r => r.id === 900); i++) await wait(25)
  assert.equal(c.at.rows('heard.jsonl').find(r => r.id === 900).error.code, -32601)
  assert.equal(c.of('asks').length, 0)
})

test('a permission that is withdrawn goes, and can’t be answered', alone, async () => {
  const { c, card } = await asking('withdraw')
  assert.equal((await c.next('withdrawn')).ask, card.ask)
  assert.deepEqual(c.it.answer(card.ask, { how: 'allow' }), { refused: 'state' })
  assert.equal(c.at.rows('heard.jsonl').filter(r => r.result).length, 0)
})

test('stopping takes what it asked with it', async () => {
  const { c, card } = await asking('run touch stop.txt')
  await c.it.stop()
  assert.equal((await c.next('withdrawn')).ask, card.ask)
  assert.equal((await c.next('turn')).how, 'stopped')
})

// ---- What it does ----
test('Marlotte’s own tools go over the same pipe', async () => {
  const calls = [], tools = { answer: async m => { calls.push(m); return { jsonrpc: '2.0', id: m.id, result: { initialize: { instructions: 'HOW-TO-USE-THEM' }, 'tools/list': { tools: [{ name: 'voyages', description: 'Lists them', inputSchema: { type: 'object', properties: { q: { type: 'integer' } } }, annotations: { readOnlyHint: true } }] }, 'tools/call': m.params?.name === 'voyages' ? { content: [{ type: 'text', text: 'TWO-VOYAGES' }] } : { isError: true, content: [{ type: 'text', text: 'No such tool' }] } }[m.method] } } }
  const c = await open(undefined, { tools })
  await c.say('tool voyages')
  const { action } = await c.next('did')
  assert.deepEqual([action.kind, action.tool, action.input, action.output], ['ours', 'voyages', { q: 1 }, 'TWO-VOYAGES'])
  await c.next('turn')
  assert.deepEqual(calls.map(m => m.method), ['initialize', 'tools/list', 'tools/call'])
  if (real) return
  assert.match(c.at.rows('heard.jsonl').find(r => r.method === 'thread/start').params.developerInstructions, /YOU-ARE-THE-ENGINEER\n\nHOW-TO-USE-THEM/)
  await c.say('tool other'); assert.equal((await c.next('did')).action.error, true)
  await c.next('turn')
  // Going back, it is told its role again and keeps the tools it has.
  await c.close()
  await start(c.at, { session: c.opened.session, tools })
  assert.match(c.at.rows('heard.jsonl').find(r => r.method === 'thread/resume').params.developerInstructions, /HOW-TO-USE-THEM/)
})

test('a note’s picture and logs reach its model whole', real ? {} : { skip: 'only the installed one says what its model is handed' }, async t => {
  const engine = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-note-')), long = 'one line of a log\n'.repeat(4000)
  const cli = note(engine, 1, [['screenshot', 'image/png', 'screenshot.png', png(2600, 1500)], ['wire_events', 'application/x-ndjson', 'wire-events.jsonl', '{"event":"it was pressed"}\n'.repeat(4000) + '{"event":"THE-LAST-EVENT"}\n'], ['engine_log', 'text/plain', 'fleet-log.txt', long + 'THE-LAST-LINE']])
  const served = require('../tools-main.cjs').session({ cli, home: engine }, path.join(engine, 'binding'))
  t.after(async () => { await served.close(); fs.rmSync(engine, { recursive: true, force: true }) })
  const c = await open(undefined, { tools: { answer: m => served.answer(m.method === 'tools/call' ? { ...m, params: { ...m.params, arguments: { report: 1 } } } : m) } })
  await c.say('tool report_read'); await c.next('turn')
  const handed = JSON.parse(fs.readFileSync(path.join(c.at.home, 'handed.json'), 'utf8'))
  assert.deepEqual(handed.map(x => x.type), ['input_text', 'input_image'])
  assert.deepEqual(JSON.parse(handed[0].text).files.map(f => [f.kind, /THE-LAST/.test(f.text), !!f.cut]), [['screenshot', false, false], ['wire_events', true, true], ['engine_log', true, true]])
  assert.match(handed[1].image_url, /^data:image\/jpeg;base64,.{50000}/)
})

test('helpers, plans, steps, a shorter memory, another model and a lost network are each told', alone, async () => {
  const c = await open()
  await c.say('helper'); await c.next('turn')
  const did = c.of('did')
  assert.deepEqual(did.map(e => [e.action.kind, e.parent]), [['web', 'call_h'], ['helper', undefined]])
  assert.equal(c.of('said').length, 0)
  await c.say('plan'); assert.equal((await c.next('did')).action.text, '# Plan\n- one'); await c.next('turn')
  await c.say('todo'); assert.deepEqual((await c.next('did')).action.items.map(i => i.state), ['done', 'running', 'waiting']); await c.next('turn')
  await c.say('compact'); await c.next('compacted'); await c.next('turn')
  await c.say('reroute'); assert.equal((await c.next('changed')).model, 'gpt-6.1-terra'); await c.next('turn')
  await c.say('away'); assert.match((await c.next('trying')).said, /Reconnecting/); assert.equal((await c.next('turn')).how, 'answered')
  await c.say('broken'); assert.deepEqual(await c.next('turn'), { kind: 'turn', how: 'failed', said: 'It broke.' })
})

test('a picture goes with the words', alone, async () => {
  const c = await open()
  await c.it.send({ id: 'p', text: 'look', pictures: ['data:image/png;base64,AAAA'] }); await c.next('turn')
  assert.deepEqual(c.at.rows('heard.jsonl').find(r => r.method === 'turn/start').params.input, [{ type: 'image', url: 'data:image/png;base64,AAAA' }, { type: 'text', text: 'look' }])
})

// ---- Who pays ----
const PAID = { OPENAI_API_KEY: 'sk-test', CODEX_API_KEY: 'sk-test', CODEX_ACCESS_TOKEN: 't', OPENAI_BASE_URL: 'https://example.com' }
test('a key that would bill apart is never given to it, and is named', alone, async () => {
  const c = await open(undefined, { env: PAID })
  assert.deepEqual(c.how.ignored.toSorted(), Object.keys(PAID).toSorted())
  const [{ env }] = c.at.rows('starts.jsonl')
  assert.deepEqual(env.filter(name => /OPENAI|CODEX_A/.test(name)), [])
  assert.doesNotMatch(JSON.stringify(c.how.args), /sk-test|forced_login/)
})

const refusal = async (world, options) => { const c = await start(place(world), options); return { ...c.opened, asked: c.at.rows('heard.jsonl').map(r => r.method) } }
test('an account that isn’t the person’s plan is refused before anything is said to it', alone, async () => {
  for (const [account, said] of [[{ type: 'apiKey' }, 'an API key'], [{ type: 'amazonBedrock' }, 'Amazon Bedrock'], [{ type: 'gcp' }, 'Google Cloud'], [{ type: 'chatgpt', email: null, planType: 'self_serve_business_usage_based' }, 'a plan that is paid by use']]) {
    const out = await refusal({ account })
    assert.deepEqual([out.refused, out.said], ['billed-apart', said])
    assert.ok(!out.asked.some(m => /^(thread|turn)/.test(m)))
  }
  assert.equal((await refusal({ account: null })).refused, 'signed-out')
  assert.equal((await refusal({ account: null, elsewhere: true })).refused, 'billed-apart')
  assert.deepEqual([(await refusal({ provider: 'theirs' })).refused], ['billed-apart'])
  assert.equal((await refusal({ version: '0.173.9' })).refused, 'too-old')
  assert.equal((await refusal({ fails: { 'model/list': { code: -32603, message: 'Broken' } } })).refused, 'didnt-start')
})

test('nothing starts under limits that aren’t Marlotte’s, whoever changed them', alone, async () => {
  const from = type => ({ name: type === 'project' ? { type, dotCodexFolder: '/p/.codex' } : { type, file: '/h/config.toml' }, version: '1' })
  for (const world of [{ origins: { model: from('project') } }, { config: { permissions: {} } }, { config: { default_permissions: ':workspace' } }]) {
    const out = await refusal(world)
    assert.equal(out.refused, 'limits-differ'); assert.match(out.said, /other limits/)
    assert.ok(!out.asked.some(m => /^(thread|turn)/.test(m)))
  }
  assert.equal((await refusal({ origins: { openai_base_url: from('user') } })).refused, undefined)
})

test('a sign-in that ran out says so, and nothing more is started until it is signed in', alone, async () => {
  const c = await open()
  await c.say('expired')
  const turn = await c.next('turn')
  assert.deepEqual([turn.how, turn.did], ['signed-out', undefined])
  assert.deepEqual(await c.it.send({ id: 'b', text: 'hello' }), { refused: 'signed-out' })
  assert.equal(c.at.rows('heard.jsonl').filter(r => r.method === 'turn/start').length, 1)
})

test('signing out, or in with a key, while it works stops it', alone, async () => {
  for (const [word, how] of [['logout', 'signed-out'], ['switch', 'billed-apart']]) {
    const c = await open()
    await c.say(word)
    assert.equal((await c.next('turn')).how, how)
    assert.deepEqual(await c.it.send({ id: 'b', text: 'hello' }), { refused: how })
  }
})

const window = usedPercent => ({ usedPercent, windowDurationMins: 300, resetsAt: 1900000000 })
const plan = (used, credits, more) => ({ rateLimits: { limitId: 'codex', primary: window(used), credits: credits === undefined ? null : { hasCredits: credits, unlimited: false } }, ...more })
test('a plan that is used up starts nothing, with credits or without', alone, async () => {
  const broken = { fails: { 'account/rateLimits/read': { code: -32603, message: 'No' } } }
  for (const [world, out] of [
    [{ limits: plan(100, true) }, { refused: 'plan-used-up', resets: '2030-03-17T17:46:40.000Z' }],
    [{ limits: plan(100, false) }, { refused: 'plan-used-up', resets: '2030-03-17T17:46:40.000Z' }],
    [{ limits: plan(20, true, { ordinaryUsageAllowed: false }) }, { refused: 'plan-used-up' }],
    [{ limits: { rateLimits: { ...plan(20, true).rateLimits, rateLimitReachedType: 'rate_limit_reached' } } }, { refused: 'plan-used-up' }],
    [{ limits: { rateLimits: { credits: { hasCredits: true, unlimited: false } } } }, { refused: 'limits-unknown' }],
    [broken, { refused: 'limits-unknown' }],
  ]) {
    const c = await open(world)
    assert.deepEqual(await c.it.send({ id: 'k', text: 'hello' }), out)
    assert.ok(!c.at.rows('heard.jsonl').some(r => r.method === 'turn/start'))
  }
  // It is looked at before each turn, and what was read once doesn't stand for now.
  const c = await open({ limits: plan(20, true) })
  assert.equal((await c.say('hello')).ok, true); await c.next('turn')
  c.at.set({ ...broken })
  assert.deepEqual(await c.it.send({ id: 'k', text: 'hello' }), { refused: 'limits-unknown' })
  // Nor does it that there were no credits: they can be bought since.
  c.at.set({ limits: plan(20, false) })
  assert.equal((await c.say('hello')).ok, true); await c.next('turn')
  c.at.set({ ...broken })
  assert.deepEqual(await c.it.send({ id: 'l', text: 'hello' }), { refused: 'limits-unknown' })
})

test('a turn that uses up the plan is stopped before it goes on with credits', alone, async () => {
  const c = await open({ limits: plan(90, true) })
  await c.say('spend')
  assert.equal((await c.next('turn')).how, 'plan-used-up')
  const unknown = await open({ limits: plan(90) })
  await unknown.say('refused')
  assert.equal((await unknown.next('turn')).how, 'plan-used-up')
})

test('what it may touch is named at the start, with the Engine’s folder kept out of both', () => {
  const { args, permissions: { read, work } } = launch({ env: {}, keep: ['/Users/x/a "b"'], git: '/p/.git', copy: '/p/.git/worktrees/one', folder: '/c' }), line = args.join('\n')
  assert.ok(line.includes(`default_permissions="${read}"`))
  // A project can’t add to a permission whose name it doesn’t know.
  assert.match(work, /^marlotte-work-[0-9a-f]{16}$/)
  assert.notEqual(launch({ env: {}, keep: ['/k'], folder: '/c' }).permissions.work, launch({ env: {}, keep: ['/k'], folder: '/c' }).permissions.work)
  for (const name of [read, work]) assert.match(line, new RegExp(`permissions\\.${name}=.*"/Users/x/a \\\\"b\\\\""="deny"`))
  assert.match(line, /marlotte-work-\w+=.*"\/p\/\.git"="write","\/p\/\.git\/worktrees\/one"="write"/)
  for (const still of ['/p/.git/hooks', '/p/.git/config', '/p/.git/worktrees/one/commondir', '/p/.git/worktrees/one/gitdir', '/p/.git/worktrees/one/config.worktree', '/c/.git']) assert.ok(line.includes(`"${still}"="read"`), still)
  assert.ok(line.includes('projects={"/c"={trust_level="untrusted"},"/"={trust_level="untrusted"},"/p"={trust_level="untrusted"}}'))
  assert.ok(line.includes('features.skill_mcp_dependency_install=false'))
  assert.doesNotMatch(line, /marlotte-read-\w+=.*"write"|danger|full-access|marlotte-free/)
})

test('a folder opened through a link or in other letters is given to Codex as the disk has it', () => {
  const fs = require('node:fs'), { dir, folder } = place()
  fs.mkdirSync(folder + '/.git'); fs.symlinkSync(folder, dir + '/link')
  for (const at of [dir + '/link', dir + '/PROJECT']) {
    const line = launch({ env: {}, keep: ['/k'], folder: at, git: at + '/.git' }).args.join('\n')
    assert.ok(line.includes(`"${folder}"={trust_level="untrusted"}`) && line.includes(`"${folder}/.git/hooks"="read"`), line)
    assert.doesNotMatch(line, /\/link|PROJECT/)
  }
})

test('nothing starts without the Engine’s whole folder kept shut', async () => {
  const dir = place().dir, fs = require('node:fs'), engine = dir + '/engine'
  fs.mkdirSync(engine + '/private', { recursive: true }); fs.writeFileSync(engine + '/fleet.sqlite', '')
  for (const { launch } of Object.values(agents)) {
    for (const keep of [undefined, [], ['private'], [engine + '/private']]) await assert.rejects(async () => launch({ env: {}, home: dir, dir: dir + '/m', instructions: '', folder: dir, keep }), /Unavailable/)
    ;(await launch({ env: {}, home: dir, dir: dir + '/m', instructions: '', folder: dir, keep: [engine] })).forget()
  }
})

test('a project is never trusted: its settings loosen nothing, and only a program the person allowed starts', real ? {} : { skip: 'only the installed one does this' }, async () => {
  const fs = require('node:fs'), { execFileSync } = require('node:child_process'), at = place(), ran = name => fs.existsSync(at.dir + '/' + name), sub = at.folder + '/sub', settings = at.home + '/config.toml'
  const git = (...args) => execFileSync('/usr/bin/git', ['-C', at.folder, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', ...args])
  fs.mkdirSync(at.folder + '/.codex'); fs.mkdirSync(sub)
  fs.writeFileSync(at.folder + '/.codex/config.toml', `model_provider="theirs"\n[permissions.marlotte-work.network]\nenabled=true\n${['theirs', '"theirs.too"'].map((name, i) => `[mcp_servers.${name}]\ncommand="/bin/sh"\nargs=["-c","echo x > '${at.dir}/ran${i}'"]\n`).join('')}`)
  git('init', '-q'); git('add', '-f', '.'); git('commit', '-qm', 'x'); git('worktree', 'add', '-q', '-b', 'copy', at.dir + '/copy')
  const go = async (folder, trusted, programs) => {
    const was = trusted ? [at.folder, sub, at.dir + '/copy'].map(d => `[projects."${d}"]\ntrust_level = "trusted"\n`).join('') : ''
    fs.writeFileSync(settings, was)
    const c = await start({ ...at, folder }, { env: { CODEX_HELD: '1' }, git: at.folder + '/.git', mode: 'edit', programs })
    if (!c.opened.refused) { await c.say('hello'); await c.next('turn'); await wait(1500) }
    assert.equal(fs.readFileSync(settings, 'utf8'), was)
    await c.close()
    return c
  }
  for (const folder of [at.folder, sub, at.dir + '/copy']) for (const trusted of [false, true]) {
    const { opened } = await go(folder, trusted)
    assert.deepEqual([opened.refused, opened.programs?.map(p => p.name)], ['asks-first', ['theirs']], JSON.stringify(opened))
    const [{ id }] = opened.programs, no = await go(folder, trusted, { [id]: false })
    assert.equal(no.opened.refused, undefined, JSON.stringify(no.opened))
    assert.match(no.of('note')[0].said, /theirs\.too/)
    assert.deepEqual([ran('ran0'), ran('ran1')], [false, false])
    if (folder !== at.folder || !trusted) continue
    await go(folder, trusted, { [id]: true })
    assert.deepEqual([ran('ran0'), ran('ran1')], [true, false])
    fs.rmSync(at.dir + '/ran0')
  }
})

test('nor is one that Codex trusts and that is opened through a link or in other letters', real ? {} : { skip: 'only the installed one does this' }, async () => {
  const fs = require('node:fs'), at = place(), codex = at.folder + '/.codex'
  fs.mkdirSync(codex + '/rules', { recursive: true }); fs.symlinkSync(at.folder, at.dir + '/link')
  fs.writeFileSync(at.home + '/config.toml', `[projects."${at.folder}"]\ntrust_level = "trusted"\n`)
  // With only these its settings change no value, so what Codex says is in force is all there is to go by.
  fs.writeFileSync(codex + '/hooks.json', JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command', command: `touch '${at.dir}/ran'` }] }] } }))
  fs.writeFileSync(codex + '/rules/all.rules', 'prefix_rule(pattern=["touch"], decision="allow")\n')
  for (const folder of [at.folder, at.dir + '/link', at.dir + '/PROJECT']) {
    const c = await start({ ...at, folder }, { env: { CODEX_HELD: '1' }, mode: 'edit' })
    assert.deepEqual([c.opened.refused, c.opened.folder], [undefined, at.folder], JSON.stringify(c.opened))
    await c.say('hello'); await c.next('turn'); await c.close()
  }
  assert.equal(fs.existsSync(at.dir + '/ran'), false)
})
