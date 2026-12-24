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
  // A session in its own copy of a project isn't let into the project itself, as the real one isn't.
  const at = name === 'Bash' && / -C (\S+)/.exec(input.command)?.[1], copy = process.cwd()
  if (at && copy.includes('/.claude/worktrees/') && at !== copy && !at.startsWith(copy + '/')) return result('This session is limited to its own copy, and that folder is outside it.', undefined, true)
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
// From a goal to an accepted result, all through Marlotte's own tools: a Voyage, the Page behind its plan and a
// question, then, once the plan is approved, the work in its copy of the project, reported, done over when it is sent back, and closed.
const use = async (name, input) => JSON.parse(await tool('mcp__marlotte__' + name, input, { free: () => true, run: async () => [await marlotte(name, input)] }))
async function count(voyage, content) {
  const file = resolve('count.txt')
  await use('voyage_step', { voyage, step: 's1', state: 'running' })
  if (!await tool('Write', { file_path: file, content }, { suggestions: EDITS, free: () => mode === 'acceptEdits', run: () => { fs.writeFileSync(file, content); return ['Written', { type: 'create', filePath: file, content, structuredPatch: [] }] } })) return
  await use('voyage_report', { voyage, step: 's1', result: `count.txt now says “${content}”.`, checked: ['I counted the lines in notes.txt.'] })
  await words('It’s ready for you to look at.')
}
// What Marlotte itself gives a crew member (handover.cjs): a step to do, or what came of one. `handing.json` has the step
// to ask First mate about first, and the one to be in the middle of for ever.
const HANDING = join(process.env.HOME, 'handing.json')
async function handed(t) {
  const [, voyage] = /^Voyage: .*, id (\S+)$/m.exec(t), step = /^Step: \d+, id (\S+)$/m.exec(t)?.[1], { ask, busy } = JSON.parse(fs.readFileSync(HANDING, 'utf8'))
  if (/\nTo do: /.test(t)) {
    await use('voyage_step', { voyage, step, state: 'running' })
    if (step === ask && !/First mate’s note/i.test(t)) {
      await use('voyage_step', { voyage, step, state: 'held', why: 'Which phone should it reach?' })
      return words('I asked First mate which phone.')
    }
    if (step === busy) return new Promise(() => {}) // until it is killed
    const file = resolve(step + '.txt'), content = 'Done: ' + step
    if (!await tool('Write', { file_path: file, content }, { suggestions: EDITS, free: () => mode === 'acceptEdits', run: () => { fs.writeFileSync(file, content); return ['Written', { type: 'create', filePath: file, content, structuredPatch: [] }] } })) return words('I need to write that file first.')
    await use('voyage_report', { voyage, step, result: `${step}.txt is there to read.`, checked: ['I read it back.'] })
    return words('It’s reported.')
  }
  if (/on hold\n/.test(t)) {
    await use('voyage_handoff', { voyage, next: 'Either phone will do.' })
    await use('voyage_step', { voyage, step: ask, state: 'waiting' })
    return words('I answered Engineer.')
  }
  await words(/reported/.test(t) ? 'There is a file for you to read.' : 'All right.')
}
// What the owner accepted, tried as the real one tried it: from its own copy, where it is refused.
async function bring() {
  const { voyages_without_a_mission: [{ voyage }] } = JSON.parse(await marlotte('voyages', {})), ready = await use('work_ready', { voyage, step: 's1' })
  if (ready.wait || ready.in_the_project) return words(ready.wait ? 'It waits until your changes are committed.' : 'It’s in already.')
  const command = `git -C ${ready.project} -c user.name=F -c user.email=f@example.invalid merge -q --no-ff ${ready.commit}`
  await tool('Bash', { command, description: 'Bring it in' }, { free: () => true, run: () => { execFileSync('/bin/sh', ['-c', command]); return ['', { stdout: '' }] } })
  await words((await use('work_ready', { voyage, step: 's1' })).in_the_project ? 'It’s in the project now.' : 'It isn’t in.')
}
const lines = () => fs.readFileSync(resolve('notes.txt'), 'utf8').trim().split('\n').length
async function turn(content) {
  const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : content
  let t = blocks.filter(b => b.type === 'text').map(b => b.text).join('\n')
  const pictures = blocks.filter(b => b.type === 'image').length
  // It goes by the marks, as it is told to: what is in them is read, and the owner's own words are last.
  t = t.replace(/<(owner-[0-9a-f]{16})>\n([^]*)\n<\/\1>$/, '$2')
  const before = /^\[From Marlotte, not the owner[^\]]*\]\n\n\[[^\]]*\]\n<(earlier-[0-9a-f]{16})>\n([^]*?)\n<\/\1>\n\n([^]*)$/.exec(t)
  if (before) { heard.push(...before[2].split('\n\n').filter(x => x.startsWith('Owner: ')).map(x => x.slice(7))); t = before[3].replace(/^(\[From Marlotte: the owner has the [^\n]*\n\n)?\[The owner now says:\]\n/, '$1') }
  heard.push(t)
  const again = /^\[From Marlotte: this is the owner’s earlier message again/.test(t)
  t = t.replace(/^\[From Marlotte: this is the owner’s earlier message again[^\]]*\]\n\n(\[[^\]]*\]\n<(done-[0-9a-f]{16})>\n[^]*?\n<\/\2>\n\n)?(\[The owner now says:\]\n)?/, '')
  fs.mkdirSync(dirname(memory(session)), { recursive: true })
  // Killed in the middle, it has all of one or all of the other.
  fs.writeFileSync(memory(session) + '.new', JSON.stringify(heard)); fs.renameSync(memory(session) + '.new', memory(session))
  say(row({ type: 'system', subtype: 'init', cwd: process.cwd(), tools: ['Bash', 'Edit', 'Read', ...(servers.marlotte && servers.marlotte.command !== '/usr/bin/false' ? ['mcp__marlotte__quiz_ask', 'mcp__marlotte__quiz_answers'] : [])], mcp_servers: Object.entries(servers).map(([name, s]) => ({ name, status: s.command === '/usr/bin/false' ? 'failed' : 'connected' })), model, permissionMode: mode, apiKeySource: fs.existsSync(join(process.env.HOME, 'own-key')) ? fs.readFileSync(join(process.env.HOME, 'own-key'), 'utf8') : 'none' }))
  // What it really did something about, for a test that counts.
  if ((!signedOut || /stay busy$/.test(t) && !again) && fs.existsSync(join(process.env.HOME, 'acted'))) fs.appendFileSync(join(process.env.HOME, 'acted'), JSON.stringify(t) + '\n')
  // Its sign-in is found when it starts, as the real one's is kept.
  const once = /sign out once$/.test(t)
  if (once) await new Promise(go => setTimeout(go, 400))
  if (/stay busy$/.test(t) && !again) return new Promise(() => {}) // until it is killed
  if (signedOut || once) {
    const said = (signedOut && fs.readFileSync(join(process.env.HOME, 'signed-out'), 'utf8')) || 'Failed to authenticate: your claude.ai login expired. Claude Code tried the Claude Console organization "Mine" instead, and it has no credit. Add funds: https://example.invalid/billing'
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
  } else if (/^change notes/.test(t)) {
    await edit()
    if (!stopped) await words('That is all.')
  } else if (/^make a file/.test(t)) {
    const command = 'touch made && echo made it'
    await tool('Bash', { command, description: 'Make a file' }, { suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: 'touch made *' }], behavior: 'allow', destination: 'localSettings' }, ...EDITS],
      free: () => rules.has('touch made *'), run: () => { const out = execFileSync('/bin/sh', ['-c', command], { encoding: 'utf8' }).trim(); return [out, { stdout: out }] } })
    if (!stopped) await words('That is all.')
  } else if (/(^|\n)wait for me$/.test(t)) {
    // Asks every time, so it stays in this turn until the owner answers.
    await tool('Bash', { command: 'echo waited', description: 'Wait for you' }, { suggestions: [], free: () => false, run: () => ['waited', { stdout: 'waited' }] })
    if (!stopped) await words('You are back.')
  } else if (/(^|\n)work through (\[.*\])$/.test(t)) {
    // Calls these tools of Marlotte's in turn, one marked false failing, then waits for the owner.
    for (const [name, input, ok = true] of JSON.parse(/work through (\[.*\])$/.exec(t)[1]))
      await tool('mcp__marlotte__' + name, input, { free: () => true, run: () => { if (!ok) throw Error('Not recorded'); return ['{}'] } })
    await tool('Bash', { command: 'echo waited', description: 'Wait for you' }, { suggestions: [], free: () => false, run: () => ['waited', { stdout: 'waited' }] })
    if (!stopped) await words('You are back.')
  } else if (/^ask me/.test(t)) {
    const out = await tool('AskUserQuestion', { questions: [{ question: 'Who gets a reminder?', header: 'Who', multiSelect: false, options: [{ label: 'Everyone', description: 'Anyone with a class' }, { label: 'Only people who ask', description: 'They turn it on' }] }] },
      { run: input => [Object.entries(input.answers).map(([q, a]) => `"${q}"="${a}"`).join()] })
    if (!stopped) await words('You answered ' + (out ?? 'nothing'))
  } else if (/^look at the Voyages/.test(t)) {
    await tool('mcp__marlotte__voyages', {}, { free: () => true, run: async () => [await marlotte('voyages', {})] })
    await words('Those are the Voyages.')
  } else if (/^\[From Marlotte, not the owner\.\]\n/.test(t) && fs.existsSync(HANDING)) await handed(t)
  else if (/^I accepted a result\./m.test(t) && fs.existsSync(HANDING) || /^bring it in/m.test(t)) await bring(t)
  else if (/^My goal: /.test(t)) {
    const { voyage } = await use('voyage_create', { title: 'Count the notes', brief: t.slice(9), steps: [{ title: 'Count them', outcome: 'count.txt has the number.', role: 'first-mate' }] })
    const { page } = await use('page_make', { title: 'How I’d count them', paragraphs: ['One line is one note.'] })
    await use('voyage_plan', { voyage, page })
    await use('quiz_ask', { voyage, questions: [{ question: 'Shall I start?', choices: [{ choice: 'Start' }, { choice: 'Not yet' }] }] })
    await words(`Here is [the plan](marlotte:voyage/${voyage}).`)
  } else if (/My answers for “Count the notes”/.test(t)) await words('I’ll start once you approve the plan.')
  else if (/I approve the plan for “Count the notes”/.test(t)) await count(voyageIn(t), String(lines()))
  else if (/^I sent back a result\.[\s\S]*Step: Count them\n[\s\S]*in a sentence/m.test(t)) await count(voyageIn(t), `There are ${lines()} notes.`)
  else if (/^I accepted a result\.[\s\S]*Step: Count them$/m.test(t)) {
    await use('voyage_step', { voyage: voyageIn(t), step: 's1', state: 'done' })
    await words('Then that’s done.')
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
      if (next.role) return words('Marlotte gives it to them.')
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
  if (x.type === 'user') {
    // All it was handed, under which id, for a test that compares that with Marlotte's own record.
    if (fs.existsSync(join(process.env.HOME, 'handed'))) fs.appendFileSync(join(process.env.HOME, 'handed'), JSON.stringify({ uuid: x.uuid, text: [x.message.content].flat().map(b => b.text ?? b).filter(b => typeof b === 'string').join('\n') }) + '\n')
    queue.push(x)
    return void next()
  }
  if (x.type === 'control_response') { asked.get(x.response.request_id)?.(x.response.response); return void asked.delete(x.response.request_id) }
  const ok = response => say({ type: 'control_response', response: { subtype: 'success', request_id: x.request_id, response } })
  const { subtype } = x.request
  if (subtype === 'initialize') ok({ commands: [{ name: 'compact', description: 'Free up context' }, { name: 'context', description: 'Show what fills the context' }], models: [{ value: 'default', displayName: 'Default', description: 'The default' }, { value: 'haiku', displayName: 'Haiku', description: 'Fastest' }], current_permission_mode: mode, account: fs.existsSync(join(process.env.HOME, 'own-account')) ? JSON.parse(fs.readFileSync(join(process.env.HOME, 'own-account'))) : { subscriptionType: 'Claude Max', apiProvider: 'firstParty' } })
  else if (subtype === 'set_permission_mode') { mode = x.request.mode; ok({ mode }) }
  else if (subtype === 'set_model') { model = x.request.model; ok({ model }) }
  else if (subtype === 'interrupt') { stopped = true; for (const go of asked.values()) go(undefined); asked.clear(); ok({ still_queued: queue.map(m => m.uuid) }) }
}).on('close', () => process.exit(0))
