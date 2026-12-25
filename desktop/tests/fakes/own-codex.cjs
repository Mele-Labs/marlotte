#!/usr/bin/env node
'use strict'
// Codex as `codex app-server` speaks, with no provider behind it. Every line either way is held to the protocol the
// real one generates (codex-shapes.cjs), and it does what 0.174.0 was seen to do: agent-codex.cjs runs the
// same assertions against that program with CODEX_REAL=1.
//
// What is said to it says what it does (`turn` below). `$CODEX_HOME/fake.json` holds the account and its limits, and
// what goes wrong: `mute` are calls it does and never answers, `fails` are calls it refuses, with the error.
const fs = require('node:fs'), { join, resolve } = require('node:path')
const { randomUUID } = require('node:crypto'), readline = require('node:readline')
const shapes = require('./codex-shapes.cjs')
const home = process.env.CODEX_HOME, file = name => join(home, name)
const read = (name, or) => { try { return JSON.parse(fs.readFileSync(file(name), 'utf8')) } catch { return or } }
const world = () => read('fake.json', {})
const sleep = ms => new Promise(go => setTimeout(go, ms)), now = () => Date.now()
const setting = name => { const i = process.argv.findIndex(a => a.startsWith(name + '=')); return i < 0 ? undefined : process.argv[i].slice(name.length + 1) }
fs.appendFileSync(file('starts.jsonl'), JSON.stringify({ args: process.argv.slice(2), env: Object.keys(process.env), cwd: process.cwd() }) + '\n')
if (process.argv.some(a => a.startsWith('permissions.')) && !setting('default_permissions')) { process.stderr.write('config defines `[permissions]` profiles but does not set `default_permissions`\n'); process.exit(1) }

const put = row => process.stdout.write(JSON.stringify(row) + '\n')
const must = no => { if (no) { process.stderr.write('Stand-in is wrong: ' + no + '\n'); process.exit(97) } }
const say = (method, params) => { must(shapes.says(method, params)); put({ method, params }) }
let asked = 0
const open = new Map()
const ask = (method, params) => new Promise(go => { must(shapes.asks(method, params)); const id = asked++; open.set(id, { method, go }); put({ method, id, params }) })
const no = (message, code = -32600) => { throw Object.assign(Error(message), { code }) }

let thread, running, hello = false
const save = () => fs.writeFileSync(file(`thread-${thread.id}.json`), JSON.stringify(thread))
const shown = t => ({ id: t.id, sessionId: t.id, status: { type: 'idle' }, cwd: t.cwd, modelProvider: 'openai', turns: [], cliVersion: '0.174.0', createdAt: 1, updatedAt: 1, ephemeral: false, preview: '', projectId: null, source: 'vscode' })
const settled = () => ({ thread: shown(thread), cwd: thread.cwd, model: thread.model, modelProvider: setting('model_provider') && !world().provider ? JSON.parse(setting('model_provider')) : world().provider ?? 'openai', approvalPolicy: 'on-request', approvalsReviewer: 'user', sandbox: { type: 'readOnly' } })
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const efforts = names => names.map(reasoningEffort => ({ reasoningEffort, description: reasoningEffort + ' thinking' }))
const MODELS = [['gpt-6.2-sol', ['low', 'medium', 'high'], true], ['gpt-6.1-terra', ['low', 'medium'], false]].map(([model, levels, isDefault]) => ({ id: model, model, displayName: model.toUpperCase(), description: 'About ' + model, hidden: false, isDefault, supportedReasoningEfforts: efforts(levels), defaultReasoningEffort: 'medium', inputModalities: ['text', 'image'] }))

const CALLS = {
  initialize() { hello = true; return { userAgent: `marlotte/${world().version ?? '0.174.0'} (Mac OS 27.0.0; arm64)`, codexHome: home, platformFamily: 'unix', platformOs: 'macos' } },
  'account/read': () => ({ account: world().account === undefined ? { type: 'chatgpt', email: 'f@example.invalid', planType: 'pro' } : world().account, requiresOpenaiAuth: !world().elsewhere }),
  'account/rateLimits/read': () => world().limits ?? { rateLimits: { limitId: 'codex', primary: { usedPercent: 10, windowDurationMins: 300, resetsAt: 1900000000 }, secondary: null, credits: { hasCredits: false, unlimited: false, balance: null } }, ordinaryUsageAllowed: true },
  'config/read': () => ({ config: { ...require('./codex-profiles.cjs')(process.argv), ...world().config }, origins: world().origins ?? {}, layers: world().layers ?? [] }),
  'model/list': () => ({ data: MODELS, nextCursor: null }),
  'thread/start'({ cwd, dynamicTools, developerInstructions }) { thread = { id: randomUUID(), cwd: fs.realpathSync(cwd), model: 'gpt-6.2-sol', told: developerInstructions, tools: dynamicTools, turns: [], pid: process.pid, allowed: [] }; save(); return settled() },
  'thread/resume'({ threadId, developerInstructions }) {
    const was = read(`thread-${threadId}.json`) ?? no(`no rollout found for thread id ${threadId}`)
    if (was.pid !== process.pid && alive(was.pid)) no(`thread ${threadId} already has an active writer`)
    thread = { ...was, pid: process.pid, allowed: [], told: developerInstructions ?? was.told }
    for (const t of thread.turns) if (t.status === 'inProgress') t.status = 'interrupted'
    save()
    return settled()
  },
  'thread/turns/list'({ threadId, limit = 20, cursor }) {
    const all = (read(`thread-${threadId}.json`) ?? no(`no rollout found for thread id ${threadId}`)).turns.toReversed(), from = Number(cursor ?? 0)
    return { data: all.slice(from, from + limit), nextCursor: from + limit < all.length ? String(from + limit) : null }
  },
  'turn/start'(params) {
    if (params.threadId !== thread?.id) no(`thread not found: ${params.threadId}`)
    // One that is busy answers with the turn that is running, and keeps what was said for when that has ended.
    if (running) { running.after.push(params); return { turn: bare(running.turn) } }
    return { turn: bare(begin(params)) }
  },
  'turn/steer'({ expectedTurnId, clientUserMessageId, input }) {
    if (!running) no('no active turn to steer')
    if (running.turn.id !== expectedTurnId) no(`expected active turn id \`${expectedTurnId}\` but found \`${running.turn.id}\``)
    running.joined.push({ clientUserMessageId, input })
    return { turnId: expectedTurnId }
  },
  'turn/interrupt'({ turnId }) { if (running?.turn.id !== turnId) no('no active turn to interrupt'); running.stopped = true; running.stop(); return {} },
}
const bare = t => ({ id: t.id, status: t.status, items: [], error: t.error ?? null })
function begin(params) {
  const turn = { id: randomUUID(), status: 'inProgress', items: [], startedAt: Math.floor(now() / 1000) }
  thread.turns.push(turn)
  running = { turn, params, joined: [], after: params.after ?? [], stop() {}, stopped: false }
  running.halt = new Promise(go => { running.stop = go })
  setImmediate(run, running)
  return turn
}
const where = r => ({ threadId: thread.id, turnId: r.turn.id })
function starts(r, item) { say('item/started', { ...where(r), item, startedAtMs: now() }); return item }
function ends(r, item) { r.turn.items.push(item); save(); say('item/completed', { ...where(r), item, completedAtMs: now() }) }
function hears(r, { clientUserMessageId, input }) { const item = { type: 'userMessage', id: randomUUID(), clientId: clientUserMessageId ?? null, content: input }; starts(r, item); ends(r, item) }
async function speak(r, text, slow) {
  const item = starts(r, { type: 'agentMessage', id: 'msg_' + randomUUID(), text: '' })
  for (const delta of text.match(/.{1,8}/gs)) { say('item/agentMessage/delta', { ...where(r), itemId: item.id, delta }); if (slow) await sleep(40); if (r.stopped) return }
  ends(r, { ...item, text })
}
async function run(r) {
  const { turn } = r, heard = r.params.input.filter(i => i.type === 'text').map(i => i.text).join(' ')
  say('turn/started', { threadId: thread.id, turn: bare(turn) })
  if (/unheard/.test(heard)) await Promise.race([sleep(200), r.halt])
  else hears(r, r.params)
  let error
  try { if (!r.stopped) await Promise.race([act(r, heard), r.halt]) } catch (e) { error = e.turn }
  while (r.joined.length && !r.stopped && !error) { const next = r.joined.shift(); hears(r, next); await speak(r, 'Also: ' + next.input.map(i => i.text).join(' ')) }
  Object.assign(turn, { status: r.stopped ? 'interrupted' : error ? 'failed' : 'completed', completedAt: Math.floor(now() / 1000), ...(error ? { error } : {}) })
  save()
  running = undefined
  say('turn/completed', { threadId: thread.id, turn: bare(turn) })
  for (const [id] of open) { open.delete(id); say('serverRequest/resolved', { threadId: thread.id, requestId: id }) }
  // What was kept for later is lost with a turn that was stopped, as the real one loses it.
  if (r.after.length && !r.stopped) begin({ ...r.after.shift(), after: r.after })
}
const fail = (message, codexErrorInfo) => { throw Object.assign(Error(message), { turn: { message, codexErrorInfo } }) }

async function command(r, line, more = {}) {
  const item = { type: 'commandExecution', id: 'call_' + randomUUID(), command: `/bin/zsh -lc '${line}'`, cwd: thread.cwd, status: 'inProgress', commandActions: [/^cat /.test(line) ? { type: 'read', command: line, name: line.slice(4), path: resolve(thread.cwd, line.slice(4)) } : { type: 'unknown', command: line }] }
  starts(r, item)
  let how = 'accept'
  if (!thread.allowed.includes(line)) {
    const words = line.split(' ')
    how = (await ask('item/commandExecution/requestApproval', { ...where(r), itemId: item.id, startedAtMs: now(), kind: 'command', command: item.command, cwd: thread.cwd, reason: 'Because', commandActions: item.commandActions, proposedExecpolicyAmendment: words, availableDecisions: ['accept', { acceptWithExecpolicyAmendment: { execpolicy_amendment: words } }, 'cancel'], ...more })).decision
    if (how !== 'accept' && how !== 'decline' && how !== 'cancel') thread.allowed.push(line)
  }
  ends(r, how === 'decline' ? { ...item, status: 'declined' } : { ...item, status: 'completed', aggregatedOutput: 'did ' + line, exitCode: 0 })
  await speak(r, how === 'decline' ? 'I didn’t.' : 'Done.')
}
async function patch(r, name) {
  const item = starts(r, { type: 'fileChange', id: 'call_' + randomUUID(), status: 'inProgress', changes: [{ path: resolve(thread.cwd, name), kind: { type: 'add' }, diff: 'hello\n' }] })
  const { decision } = await ask('item/fileChange/requestApproval', { ...where(r), itemId: item.id, startedAtMs: now(), reason: null })
  if (decision !== 'decline') fs.writeFileSync(item.changes[0].path, 'hello\n')
  ends(r, { ...item, status: decision === 'decline' ? 'declined' : 'completed' })
}
const limitsNow = used => say('account/rateLimits/updated', { rateLimits: { limitId: 'codex', primary: { usedPercent: used, windowDurationMins: 300, resetsAt: 1900000000 }, credits: null } })
// What it does for what was said, by its first word.
const DOES = {
  slow: r => speak(r, 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen', true),
  run: (r, rest) => command(r, rest),
  site: r => command(r, 'curl example.com', { networkApprovalContext: { host: 'example.com', protocol: 'https' }, availableDecisions: ['accept', { applyNetworkPolicyAmendment: { network_policy_amendment: { action: 'allow', host: 'example.com' } } }, 'cancel'] }),
  human: r => command(r, 'sign it', { kind: 'humanCommand', availableDecisions: ['accept', 'cancel'] }),
  patch: (r, rest) => patch(r, rest),
  async ask(r, rest) { const { answers } = await ask('item/tool/requestUserInput', { ...where(r), itemId: 'call_q', isBlocking: true, questions: [{ id: 'q1', header: 'Colour', question: 'Which colour?', isOther: true, isSecret: rest === 'secret', options: [{ label: 'Red', description: 'Warm' }, { label: 'Blue', description: 'Cool' }] }] }); await speak(r, 'You said ' + (answers.q1?.answers[0] ?? 'nothing')) },
  async reach(r) { const out = await ask('item/permissions/requestApproval', { ...where(r), itemId: 'call_r', cwd: thread.cwd, startedAtMs: now(), reason: 'To read it', permissions: { network: { enabled: true }, fileSystem: { read: null, write: ['/tmp/there'] } } }); await speak(r, JSON.stringify(out)) },
  async server(r, rest) { const out = await ask('mcpServer/elicitation/request', { threadId: thread.id, turnId: r.turn.id, serverName: 'theirs', mode: rest === 'page' ? 'url' : 'form', message: 'Go on?', ...(rest === 'page' ? { url: 'https://example.com', elicitationId: 'e' } : { requestedSchema: { type: 'object', properties: {} } }) }); await speak(r, out.action) },
  async tool(r, rest) {
    const item = starts(r, { type: 'dynamicToolCall', id: 'call_' + randomUUID(), namespace: 'marlotte', tool: rest, arguments: { q: 1 }, status: 'inProgress' })
    const out = await ask('item/tool/call', { ...where(r), callId: item.id, namespace: 'marlotte', tool: rest, arguments: { q: 1 } })
    ends(r, { ...item, status: out.success ? 'completed' : 'failed', ...out })
  },
  async helper(r) {
    const item = starts(r, { type: 'collabAgentToolCall', id: 'call_h', tool: 'spawnAgent', status: 'inProgress', senderThreadId: thread.id, receiverThreadIds: ['helper-1'], prompt: 'Look', agentsStates: {} })
    say('item/completed', { threadId: 'helper-1', turnId: 'h', completedAtMs: now(), item: { type: 'agentMessage', id: 'hm', text: 'A helper’s own words' } })
    say('item/completed', { threadId: 'helper-1', turnId: 'h', completedAtMs: now(), item: { type: 'webSearch', id: 'hw', query: 'boats' } })
    ends(r, { ...item, status: 'completed' })
  },
  async plan(r) { ends(r, starts(r, { type: 'plan', id: 'p1', text: '# Plan\n- one' })) },
  async todo(r) { say('turn/plan/updated', { ...where(r), plan: [{ step: 'one', status: 'completed' }, { step: 'two', status: 'inProgress' }, { step: 'three', status: 'pending' }] }) },
  async compact(r) { ends(r, starts(r, { type: 'contextCompaction', id: 'c1' })) },
  async reroute(r) { say('model/rerouted', { ...where(r), fromModel: 'gpt-6.2-sol', toModel: 'gpt-6.1-terra', reason: 'highRiskCyberActivity' }) },
  async away(r) { say('error', { ...where(r), willRetry: true, error: { message: 'Reconnecting... waiting for network', codexErrorInfo: { responseStreamDisconnected: { httpStatusCode: null } } } }); await sleep(30); await speak(r, 'Back.') },
  async odd(r) { put({ method: 'item/new/kind', id: 900, params: {} }); put({ method: 'something/new', params: {} }); await speak(r, 'Still here.') },
  async withdraw(r) { void command(r, 'touch later'); await sleep(40); const [id] = open.keys(); open.delete(id); say('serverRequest/resolved', { threadId: thread.id, requestId: id }); await speak(r, 'Never mind.') },
  async die() { await sleep(30); process.kill(process.pid, 'SIGKILL') },
  async expired() { fail('Your access token could not be refreshed because your refresh token has expired. Please log out and sign in again.', 'unauthorized') },
  async refused() { fail('You’ve hit your usage limit.', 'usageLimitExceeded') },
  async broken() { fail('It broke.', 'internalServerError') },
  async spend(r) { await speak(r, 'So far.'); limitsNow(100); await speak(r, 'one two three four five six seven eight nine ten eleven twelve', true) },
  async logout(r) { say('account/updated', { authMode: null, planType: null }); await speak(r, 'one two three four five six seven', true) },
  async switch(r) { say('account/updated', { authMode: 'apikey', planType: null }); await speak(r, 'one two three four five six seven', true) },
}
const act = (r, heard) => { const [word, ...rest] = heard.split(' '); return Object.hasOwn(DOES, word) ? DOES[word](r, rest.join(' ')) : speak(r, 'You said: ' + heard) }

readline.createInterface({ input: process.stdin }).on('line', text => {
  const row = JSON.parse(text), { id, method, params } = row
  fs.appendFileSync(file('heard.jsonl'), text + '\n')
  if (!method) {
    const one = open.get(id)
    if (!one) return
    open.delete(id)
    if (row.error) return
    must(shapes.answer(one.method, row.result))
    return one.go(row.result)
  }
  if (id === undefined) return
  const { mute = [], fails = {} } = world()
  try {
    if (method !== 'initialize' && !hello) no('Not initialized')
    const not = shapes.call(method, params)
    if (not) no('Invalid request: ' + not)
    if (fails[method]) { const { times, ...error } = fails[method]; if (!times || (CALLS.n = (CALLS.n ?? 0) + 1) <= times) no(error.message, error.code) }
    const result = CALLS[method](params)
    must(shapes.result(method, result))
    if (!mute.includes(method)) put({ id, result })
  } catch (error) { if (error.code === undefined) { process.stderr.write(error.stack + '\n'); process.exit(98) } put({ id, error: { code: error.code, message: error.message } }) }
}).on('close', () => process.exit(0))
