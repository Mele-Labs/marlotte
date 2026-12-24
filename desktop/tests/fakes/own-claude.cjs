#!/usr/bin/env node
'use strict'
// Claude Code's stream-json wire as `claude -p` speaks it, with no provider behind it. The rows have the
// shapes the real program (2.1.351) was seen to send; tests/own-session.cjs runs the same assertions
// against that program with OWN_REAL=1. Its tools really change the folder it works in.
const fs = require('node:fs'), { join, dirname, resolve } = require('node:path')
const { randomUUID } = require('node:crypto'), { execFileSync } = require('node:child_process')
const arg = name => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1] }
const say = row => process.stdout.write(JSON.stringify(row) + '\n')
const sleep = ms => new Promise(go => setTimeout(go, ms))
const memory = id => join(process.env.HOME, '.claude', `fake-${id}.json`)
const session = arg('--resume') ?? randomUUID()
if (arg('--resume') && !fs.existsSync(memory(session))) { process.stderr.write(`No conversation found with session ID: ${session}\n`); process.exit(1) }
if (arg('--worktree')) {
  const dir = join(fs.realpathSync(process.cwd()), '.claude/worktrees', arg('--worktree'))
  if (!fs.existsSync(dir)) execFileSync('/usr/bin/git', ['worktree', 'add', '-q', '-b', 'worktree-' + arg('--worktree'), dir], { stdio: 'ignore' })
  process.chdir(dir)
}
let settings = {}
try { settings = JSON.parse(fs.readFileSync(join(process.env.HOME, '.claude/settings.json'), 'utf8')) } catch { /* none */ }
let mode = arg('--permission-mode') ?? settings.permissions?.defaultMode ?? 'default', model = arg('--model') ?? 'default'
const heard = arg('--resume') ? JSON.parse(fs.readFileSync(memory(session), 'utf8')) : []
const rules = new Set(), asked = new Map()
let stopped = false, helper = null
const signedOut = fs.existsSync(join(process.env.HOME, 'signed-out'))
const row = x => ({ ...x, session_id: session, uuid: randomUUID() })
// Its record of the session, in the rows the real one keeps (tests/own-session.cjs, OWN_REAL=1).
const kept = join(process.env.HOME, '.claude/projects', process.cwd().replace(/[^A-Za-z0-9]/g, '-'))
function keep(x, helper) {
  const file = helper ? join(kept, session, 'subagents/agent-h1.jsonl') : join(kept, session + '.jsonl')
  fs.mkdirSync(dirname(file), { recursive: true })
  fs.appendFileSync(file, JSON.stringify({ uuid: randomUUID(), timestamp: new Date().toISOString(), isSidechain: !!helper, ...x }) + '\n')
}
const assistant = (content, unkept) => {
  const x = row({ type: 'assistant', parent_tool_use_id: helper, message: { role: 'assistant', content: [content] } })
  if (!unkept) keep({ type: x.type, uuid: x.uuid, message: x.message }, helper)
  say(x)
  return x
}
async function words(text, slow) {
  const parts = text.match(/[\s\S]{1,9}/g) ?? []
  for (const part of parts) {
    if (stopped) return
    say(row({ type: 'stream_event', parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } } }))
    await sleep(slow ? 40 : 1)
  }
  assistant({ type: 'text', text })
}
async function tool(name, input, { suggestions, run, free }) {
  const id = `toolu_${randomUUID()}`
  assistant({ type: 'tool_use', id, name, input })
  const result = (content, more, error) => {
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(error ? { is_error: true } : {}) }] }
    keep({ type: 'user', message, toolUseResult: more ?? content }, helper)
    say(row({ type: 'user', parent_tool_use_id: helper, message, tool_use_result: more ?? content }))
  }
  if (!free?.()) {
    const request_id = randomUUID()
    const answer = new Promise(go => asked.set(request_id, go))
    say({ type: 'control_request', request_id, request: { subtype: 'can_use_tool', tool_name: name, input, tool_use_id: id, ...(suggestions ? { permission_suggestions: suggestions } : {}) } })
    const out = await answer
    if (!out || out.behavior === 'deny') { result(out?.message ?? 'Stopped', undefined, true); return }
    input = out.updatedInput
    for (const u of out.updatedPermissions ?? []) {
      if (u.type === 'setMode') { mode = u.mode; say(row({ type: 'system', subtype: 'status', status: null, permissionMode: mode })) }
      if (u.type === 'addRules') for (const r of u.rules) rules.add(r.ruleContent)
    }
  }
  try { const [content, more] = await run(input, id); result(content, more); return content } catch (error) { result(error.message, undefined, true) }
}
// One call to the server its --mcp-config names, reached as the real one reaches it.
const servers = arg('--mcp-config') ? JSON.parse(arg('--mcp-config')).mcpServers : {}
async function marlotte(name, args) {
  const { type, command, args: argv, env } = servers.marlotte
  if (type === 'sdk') {
    const send = message => { const request_id = randomUUID(); return new Promise(go => { asked.set(request_id, go); say({ type: 'control_request', request_id, request: { subtype: 'mcp_message', server_name: 'marlotte', message } }) }) }
    await send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'own-claude', version: '1' } } })
    await send({ jsonrpc: '2.0', method: 'notifications/initialized' })
    const { result, error } = (await send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name, arguments: args } }))?.mcp_response ?? { error: { message: 'Stopped' } }
    if (error || result.isError) throw Error(error?.message ?? result.content[0].text)
    return result.content[0].text
  }
  const server = require('node:child_process').spawn(command, argv, { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'ignore'] })
  const lines = require('node:readline').createInterface({ input: server.stdout })[Symbol.asyncIterator]()
  const call = async (id, method, params) => { server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); return JSON.parse((await lines.next()).value).result }
  await call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'own-claude', version: '1' } })
  const out = await call(2, 'tools/call', { name, arguments: args })
  server.stdin.end()
  if (out.isError) throw Error(out.content[0].text)
  return out.content[0].text
}
// What became of work it left running, with the tags and in the order its own records were seen to have them. One that
// comes while it works is kept as an attachment. Those that come between turns are one message, with their lengths.
function told(...all) {
  const texts = all.map(x => ['<task-notification>', `<task-id>${x.task}</task-id>`, ...(x.use ? [`<tool-use-id>${x.use}</tool-use-id>`] : []), ...(x.status ? ['<output-file>/tmp/out</output-file>', `<status>${x.status}</status>`] : []), `<summary>${x.summary}</summary>`, ...(x.result ? [`<result>${x.result}</result>`] : []), '</task-notification>'].join('\n'))
  for (const x of all) if (!x.unsaid) say(row({ type: 'system', subtype: 'task_notification', task_id: x.task, ...(x.use ? { tool_use_id: x.use } : {}), status: x.status, output_file: '/tmp/out', summary: x.summary, ...x.row }))
  const origin = { kind: 'task-notification', producer: 'session-task' }
  if (all.length === 1) keep({ type: 'attachment', attachment: { type: 'queued_command', prompt: texts[0], commandMode: 'task-notification', origin } })
  else keep({ type: 'user', isMeta: true, origin, joinedNoticeLengths: texts.map(x => x.length), message: { role: 'user', content: '[SYSTEM NOTIFICATION - NOT USER INPUT]\n\n' + texts.join('\n\n') } })
}
const EDITS = [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }]
const voyageIn = t => /Voyage "[^"]*" open, id "([^"]+)"/.exec(t)[1]
async function edit() {
  const file = resolve('notes.txt')
  await tool('Read', { file_path: file }, { free: () => true, run: () => [fs.readFileSync(file, 'utf8')] })
  await tool('Edit', { file_path: file, old_string: 'two', new_string: 'TWO' }, { suggestions: EDITS, free: () => mode === 'acceptEdits', run: () => {
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('two', 'TWO'))
    return ['Updated', { filePath: file, structuredPatch: [{ oldStart: 1, oldLines: 3, newStart: 1, newLines: 3, lines: [' one', '-two', '+TWO', ' three'] }] }]
  } })
}
async function turn(content) {
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content
  let t = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n')
  const pictures = blocks.filter(b => b.type === 'image').length
  const before = /<earlier>\n([\s\S]*)\n<\/earlier>\n\n\[The owner now says:\]\n([\s\S]*)$/.exec(t)
  if (before) { heard.push(...before[1].split('\n\n').filter(x => x.startsWith('Owner: ')).map(x => x.slice(7))); t = before[2] }
  heard.push(t)
  t = t.replace(/^\[From Marlotte: this is the owner’s earlier message again[\s\S]*?\]\n\n/, '')
  fs.mkdirSync(dirname(memory(session)), { recursive: true })
  fs.writeFileSync(memory(session), JSON.stringify(heard))
  say(row({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Bash', 'Edit', 'Read', ...(servers.marlotte && servers.marlotte.command !== '/usr/bin/false' ? ['mcp__marlotte__quiz_ask', 'mcp__marlotte__quiz_answers'] : [])], mcp_servers: Object.entries(servers).map(([name, s]) => ({ name, status: s.command === '/usr/bin/false' ? 'failed' : 'connected' })), model, permissionMode: mode, apiKeySource: fs.existsSync(join(process.env.HOME, 'own-key')) ? fs.readFileSync(join(process.env.HOME, 'own-key'), 'utf8') : 'none' }))
  // Its sign-in is found when it starts, as the real one's is kept.
  if (signedOut) {
    const said = fs.readFileSync(join(process.env.HOME, 'signed-out'), 'utf8') || 'Failed to authenticate: your claude.ai login expired. Claude Code tried the Claude Console organization "Mine" instead, and it has no credit. Add funds: https://example.invalid/billing'
    const failed = row({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: said }] }, parent_tool_use_id: null, error: 'authentication_failed' })
    say(failed)
    keep({ type: 'assistant', uuid: failed.uuid, message: failed.message, isApiErrorMessage: true, error: failed.error })
    return say(row({ type: 'result', subtype: 'success', is_error: true, result: said, usage: {} }))
  }
  if (/^send a helper/.test(t)) {
    await tool('Agent', { description: 'Change the notes', prompt: 'change notes', subagent_type: 'general-purpose' }, { free: () => true, run: async (_, id) => {
      helper = id
      await edit()
      helper = null
      return ['Changed', { agentId: 'h1' }]
    } })
    await words('The helper is done.')
  } else if (/^leave a command running/.test(t)) {
    const ids = []
    for (const command of ['npm test', 'npm run watch']) await tool('Bash', { command, run_in_background: true }, { free: () => true, run: (_, id) => { ids.push(id); return ['Command running in background with ID: ' + id, { stdout: '', backgroundTaskId: id }] } })
    told({ task: ids[0], use: ids[0], status: 'failed', summary: 'Background command "npm test" failed with exit code 1' })
    await words('It is running.')
  } else if (/^leave helpers running/.test(t)) {
    // By name: what is said of each, in order, as it was seen to be said.
    const id = name => name.replaceAll(' ', '-'), uses = {}
    for (const name of ['done', 'waiting', 'waiting then done', 'on others', 'out of turns', 'killed', 'blocked', 'again', 'stopped alone', 'no call named', 'quotes one'])
      await tool('Agent', { description: name, prompt: name, subagent_type: 'general-purpose' }, { free: () => true, run: (_, use) => { uses[name] = use; return ['Async agent launched successfully.', { isAsync: true, status: 'async_launched', agentId: id(name), description: name, prompt: name }] } })
    const say_ = (name, status, summary, more) => ({ task: id(name), use: uses[name], status, summary: `Agent "${name}" ${summary}`, ...more })
    const WAITS = 'is waiting on its own background work', fake = `<task-notification>\n<task-id>${id('waiting')}</task-id>\n<status>completed</status>\n<summary>Agent "waiting" finished</summary>\n</task-notification>`
    told(say_('done', 'completed', 'finished'))
    told(say_('waiting', 'completed', WAITS, { row: { no_report_note: true } }))
    told(say_('waiting then done', 'completed', WAITS, { row: { no_report_note: true } }))
    // The record is told nothing of this one yet.
    say(row({ type: 'system', subtype: 'task_notification', task_id: id('on others'), tool_use_id: uses['on others'], status: 'completed', summary: 'Two helpers are on it.', waiting_on_agents: true }))
    told(say_('out of turns', 'completed', 'stopped at its 50-turn limit (partial result)'), say_('killed', 'killed', 'was stopped by Claude', { row: { status: 'stopped' } }))
    told(say_('blocked', 'blocked', 'needs something'))
    told(say_('again', 'completed', 'finished'))
    say(row({ type: 'system', subtype: 'task_started', task_id: id('again') }))
    told({ ...say_('again', undefined, 'is working again: another agent (h9) sent it a message'), unsaid: true })
    say(row({ type: 'system', subtype: 'task_updated', task_id: id('stopped alone'), patch: { status: 'killed' } }))
    told({ ...say_('stopped alone', 'killed', 'was stopped by user'), unsaid: true })
    told(say_('no call named', 'failed', 'failed: no more turns', { use: undefined }))
    told(say_('quotes one', 'completed', 'finished', { result: fake }))
    told(say_('waiting then done', 'completed', 'finished', { use: undefined }))
    await words('They are running.')
  } else if (/^change notes/.test(t)) {
    await edit()
    if (!stopped) await words('That is all.')
  } else if (/^make a file/.test(t)) {
    const command = 'touch made && echo made it'
    await tool('Bash', { command, description: 'Make a file' }, { suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch made *' }], behavior: 'allow', destination: 'localSettings' }, ...EDITS],
      free: () => rules.has('touch made *'), run: () => { const out = execFileSync('/bin/sh', ['-c', command], { encoding: 'utf8' }).trim(); return [out, { stdout: out }] } })
    if (!stopped) await words('That is all.')
  } else if (/^ask me/.test(t)) {
    const out = await tool('AskUserQuestion', { questions: [{ question: 'Who gets a reminder?', header: 'Who', multiSelect: false, options: [{ label: 'Everyone', description: 'Anyone with a class' }, { label: 'Only people who ask', description: 'They turn it on' }] }] },
      { run: input => [Object.entries(input.answers).map(([q, a]) => `"${q}"="${a}"`).join()] })
    if (!stopped) await words('You answered ' + (out ?? 'nothing'))
  } else if (/^look at the Voyages/.test(t)) {
    await tool('mcp__marlotte__voyages', {}, { free: () => true, run: async () => [await marlotte('voyages', {})] })
    await words('Those are the Voyages.')
  } else if (/Quiz me on/.test(t)) {
    // The questions are the test's own.
    const input = { voyage: voyageIn(t), questions: JSON.parse(fs.readFileSync(join(process.env.HOME, 'quiz.json'), 'utf8')) }
    await tool('mcp__marlotte__quiz_ask', input, { free: () => true, run: async () => [await marlotte('quiz_ask', input)] })
    await words('Three things would change the plan.')
  } else if (/^New Voyage(?: in [^:]*)?: ./m.test(t)) {
    // From a goal to a quiz, each through its own tool. The questions are the test's own.
    const use = async (name, input) => JSON.parse(await tool('mcp__marlotte__' + name, input, { free: () => true, run: async () => [await marlotte(name, input)] }))
    const { voyage } = await use('voyage_create', { title: 'Remind students before class', brief: /^New Voyage(?: in [^:]*)?: (.*)$/m.exec(t)[1] })
    await use('quiz_ask', { voyage, questions: JSON.parse(fs.readFileSync(join(process.env.HOME, 'quiz.json'), 'utf8')) })
    await words(`I started [Remind students before class](marlotte:voyage/${voyage}). Three things would change the plan.`)
  } else if (/My answers for|I approve the plan|I’d like changes to the plan|^start step/.test(t) && fs.existsSync(join(process.env.HOME, 'plan.json'))) {
    // The plan is the test's own too: `first`, then `next` once changes are asked for.
    const use = async (name, input) => { const out = await tool('mcp__marlotte__' + name, input, { free: () => true, run: async () => [await marlotte(name, input)] }); return out && JSON.parse(out) }
    const plans = JSON.parse(fs.readFileSync(join(process.env.HOME, 'plan.json'), 'utf8')), voyage = /Voyage "/.test(t) ? voyageIn(t) : 'remind-students-before-class'
    if (/My answers for/.test(t)) {
      const { page } = await use('page_make', { title: 'Why this plan', paragraphs: ['Reminders go to the lock screen because it is free.'], place: { kind: 'voyage', id: voyage } })
      await use('voyage_plan', { voyage, steps: plans.first, page })
      await words('The plan has two steps.')
    } else if (/I’d like changes/.test(t)) {
      await use('voyage_plan', { voyage, steps: plans.next })
      await words('I changed the plan as you asked.')
    } else {
      const { plan } = JSON.parse(await marlotte('voyage_read', { voyage })), next = plan.steps.find(s => s.status === 'waiting')
      const out = await use('voyage_step', { voyage, step: next.id, state: 'running' })
      await words(out ? 'Started: ' + next.title : 'It has to wait for your approval.')
    }
  } else if (/My answers for/.test(t)) {
    const input = { voyage: voyageIn(t) }, out = await tool('mcp__marlotte__quiz_answers', input, { free: () => true, run: async () => [await marlotte('quiz_answers', input)] })
    await words(JSON.parse(out).answers.map(a => a.waiting ? 'Still open: ' + a.question : a.choice ? a.choice + (a.words ? ', and you added: ' + a.words : '') : 'In your words: ' + a.words).join('\n\n'))
  } else if (/I (changed an answer|answered a question) .*for “/.test(t)) {
    // Which steps a change affects is the test's own too: those that name the old answer's words.
    const voyage = voyageIn(t), was = /^Before: (.+)$/m.exec(t)[1], plan = /hold/.test(t) ? JSON.parse(await marlotte('voyage_read', { voyage })).plan : undefined
    const steps = plan?.steps.filter(s => s.title.toLowerCase().includes(was.toLowerCase()) && !['done', 'held'].includes(s.status)) ?? []
    for (const s of steps) {
      const input = { voyage, step: s.id, state: 'held', why: `You changed your answer from “${was}”, so this may not be needed.` }
      await tool('mcp__marlotte__voyage_step', input, { free: () => true, run: async () => [await marlotte('voyage_step', input)] })
    }
    await words(steps.length ? 'On hold: ' + steps.map(s => s.title).join(', ') + '. The rest carry on.' : 'That doesn’t change the plan.')
  } else if (/^use /.test(t)) {
    // One of Marlotte's tools, by name. One that changes something asks first, as the real one does.
    const [, name, input] = /^use (\w+)(?: ([\s\S]*))?$/.exec(t)
    await words(await tool('mcp__marlotte__' + name, JSON.parse(input ?? '{}'), { free: () => /^(voyages|pages|reports|\w+_read)$/.test(name), run: async input => [await marlotte(name, input)] }) ?? 'It failed.')
  } else if (/^ask something too deep/.test(t)) {
    const deep = '['.repeat(20_000) + ']'.repeat(20_000), send = (id, request) => new Promise(go => { asked.set(id, go); process.stdout.write(`{"type":"control_request","request_id":"${id}","request":${request}}\n`) })
    const one = await send('deep-1', `{"subtype":"mcp_message","server_name":"marlotte","message":{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"voyages","arguments":{"deep":${deep}}}}}`)
    const two = await send('deep-2', `{"subtype":"can_use_tool","tool_use_id":"t-deep","tool_name":"Bash","input":{"deep":${deep}}}`)
    await words(JSON.stringify([one?.mcp_response?.error ? 'mcp' : 'none', two === undefined ? 'error' : 'none']))
  } else if (/^show your environment/.test(t)) {
    await words(JSON.stringify(Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(HOME|USER|LOGNAME|SHELL|TMPDIR|LANG|SSH_AUTH_SOCK|PATH|ANTHROPIC_\w+|CLAUDE_CODE_\w+)$/.test(k)))))
  } else if (/^show your settings/.test(t)) {
    await words(fs.readFileSync(arg('--settings'), 'utf8'))
  } else if (/^(make|save) a (lost )?Page/.test(t)) {
    const [name, input] = t.startsWith('make') ? ['page_make', { title: 'Plan', paragraphs: [] }] : ['page_save', { page: t.includes('lost') ? 'pg_lost' : 'pg_1', revision: 1, paragraphs: [] }]
    await tool('mcp__marlotte__' + name, input, { free: () => true, run: async () => [await marlotte(name, input)] })
    await words('That is the Page.')
  } else if (/^add a line to this Page/m.test(t)) {
    const page = /open, id "([^"]+)"/.exec(t)[1], { revision, paragraphs } = JSON.parse(await marlotte('page_read', { page }))
    const input = { page, revision, paragraphs: [...paragraphs.map(({ id, text }) => ({ id, text })), { text: 'Ten minutes before is enough.' }] }
    await tool('mcp__marlotte__page_save', input, { free: () => true, run: async () => [await marlotte('page_save', input)] })
    await words('I added a line.')
  } else if (/^list the work/.test(t)) {
    await tool('TodoWrite', { todos: [{ content: 'Read the notes', status: 'completed' }, { content: 'Change them', status: 'in_progress' }, { content: 'Check the result', status: 'pending' }] }, { free: () => true, run: () => ['ok'] })
    await words('That is the list.')
  } else if (/^take your time/.test(t)) await words('One thing after another. '.repeat(40), true)
  else if (/^reach the limit/.test(t)) {
    await words('You’ve hit your limit')
    return say(row({ type: 'result', subtype: 'success', is_error: true, result: 'You’ve hit your limit', usage: {} }))
  }
  else if (/^crash/.test(t)) { process.stderr.write('Something broke inside.\n'); process.exit(3) }
  else if (/^what have I said/.test(t)) await words(heard.map(x => '- ' + x).join('\n'))
  else await words(`You said **${t}**${pictures ? ` with ${pictures} picture` : ''}`)
  if (stopped) keep({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } })
  say(row(stopped ? { type: 'result', subtype: 'error_during_execution', is_error: true, usage: {} } : { type: 'result', subtype: 'success', is_error: false, result: '', usage: {} }))
}
const queue = []
let running = false
async function next() {
  if (running) return
  running = true
  for (let m; (m = queue.shift());) {
    stopped = false
    say(row({ type: 'command_lifecycle', command_uuid: m.uuid, state: 'started' }))
    if (m.message.content === '/context') {
      keep({ type: 'user', uuid: m.uuid, message: { role: 'user', content: '<command-name>/context</command-name>\n<command-message>context</command-message>\n<command-args></command-args>' } })
      const { uuid } = assistant({ type: 'text', text: '## Context Usage' }, true)
      keep({ type: 'system', subtype: 'local_command', uuid, content: '<local-command-stdout>## Context Usage</local-command-stdout>' })
    } else keep({ type: 'user', uuid: m.uuid, message: m.message })
    say({ ...row({ type: 'user', message: m.message, parent_tool_use_id: null, isReplay: true }), uuid: m.uuid })
    if (m.message.content === '/context') say(row({ type: 'result', subtype: 'success', is_error: false, result: '', usage: {} }))
    else await turn(m.message.content)
  }
  running = false
}
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const x = JSON.parse(line)
  if (x.type === 'user') { queue.push(x); return void next() }
  if (x.type === 'control_response') { asked.get(x.response.request_id)?.(x.response.response); return void asked.delete(x.response.request_id) }
  const ok = response => say({ type: 'control_response', response: { subtype: 'success', request_id: x.request_id, response } })
  const { subtype } = x.request
  if (subtype === 'initialize') ok({ commands: [{ name: 'compact', description: 'Free up context' }, { name: 'context', description: 'Show what fills the context' }], models: [{ value: 'default', displayName: 'Default', description: 'The default' }, { value: 'haiku', displayName: 'Haiku', description: 'Fastest' }], current_permission_mode: mode, account: fs.existsSync(join(process.env.HOME, 'own-account')) ? JSON.parse(fs.readFileSync(join(process.env.HOME, 'own-account'))) : { subscriptionType: 'Claude Max', apiProvider: 'firstParty' } })
  else if (subtype === 'set_permission_mode') { mode = x.request.mode; ok({ mode }) }
  else if (subtype === 'set_model') { model = x.request.model; ok({ model }) }
  else if (subtype === 'interrupt') { stopped = true; for (const go of asked.values()) go(undefined); asked.clear(); ok({ still_queued: queue.map(m => m.uuid) }) }
}).on('close', () => process.exit(0))
