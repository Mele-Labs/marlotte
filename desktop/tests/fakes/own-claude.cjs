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
let stopped = false, n = 0, helper = null
const row = x => ({ ...x, session_id: session, uuid: randomUUID() })
const assistant = content => say(row({ type: 'assistant', parent_tool_use_id: helper, message: { role: 'assistant', content: [content] } }))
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
  const id = `toolu_${process.pid}_${++n}`
  assistant({ type: 'tool_use', id, name, input })
  const result = (content, more, error) => say(row({ type: 'user', parent_tool_use_id: helper, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...(error ? { is_error: true } : {}) }] }, tool_use_result: more ?? content }))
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
  try { const [content, more] = await run(input); result(content, more); return content } catch (error) { result(error.message, undefined, true) }
}
// The command that asks a quiz, once the test has given this session one.
const quizTool = () => { try { return JSON.parse(fs.readFileSync(join(process.env.HOME, 'quiz-tool.json'), 'utf8')) } catch { /* none */ } }
const EDITS = [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }]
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
  fs.mkdirSync(dirname(memory(session)), { recursive: true })
  fs.writeFileSync(memory(session), JSON.stringify(heard))
  say(row({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Bash', 'Edit', 'Read', ...(quizTool() ? ['mcp__marlotte__quiz_ask'] : [])], mcp_servers: [], model, permissionMode: mode }))
  if (/^send a helper/.test(t)) {
    await tool('Agent', { description: 'Change the notes', prompt: 'change notes', subagent_type: 'general-purpose' }, { free: () => true, run: async () => {
      helper = `toolu_${process.pid}_${n}`
      await edit()
      helper = null
      return ['Changed']
    } })
    await words('The helper is done.')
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
  } else if (/Quiz me on/.test(t)) {
    const { command, questions } = quizTool(), voyage = /Voyage "[^"]*" open, id "([^"]+)"/.exec(t)[1]
    await tool('mcp__marlotte__quiz_ask', { voyage, questions }, { free: () => true, run: input => [execFileSync(command[0], [...command.slice(1), JSON.stringify(input)], { encoding: 'utf8' })] })
    await words('Three things would change the plan.')
  } else if (/^list the work/.test(t)) {
    await tool('TodoWrite', { todos: [{ content: 'Read the notes', status: 'completed' }, { content: 'Change them', status: 'in_progress' }, { content: 'Check the result', status: 'pending' }] }, { free: () => true, run: () => ['ok'] })
    await words('That is the list.')
  } else if (/^take your time/.test(t)) await words('One thing after another. '.repeat(40), true)
  else if (/^crash/.test(t)) { process.stderr.write('Something broke inside.\n'); process.exit(3) }
  else if (/^what have I said/.test(t)) await words(heard.map(x => '- ' + x).join('\n'))
  else await words(`You said **${t}**${pictures ? ` with ${pictures} picture` : ''}`)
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
    if (m.message.content === '/context') assistant({ type: 'text', text: '## Context Usage' })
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
  if (subtype === 'initialize') ok({ commands: [{ name: 'compact', description: 'Free up context' }, { name: 'context', description: 'Show what fills the context' }], models: [{ value: 'default', displayName: 'Default', description: 'The default' }, { value: 'haiku', displayName: 'Haiku', description: 'Fastest' }], current_permission_mode: mode })
  else if (subtype === 'set_permission_mode') { mode = x.request.mode; ok({ mode }) }
  else if (subtype === 'set_model') { model = x.request.model; ok({ model }) }
  else if (subtype === 'interrupt') { stopped = true; for (const go of asked.values()) go(undefined); asked.clear(); ok({ still_queued: queue.map(m => m.uuid) }) }
}).on('close', () => process.exit(0))
