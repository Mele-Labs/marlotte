#!/usr/bin/env node
'use strict'
// The Codex installed on this Mac, for agent-codex.cjs with CODEX_REAL=1. macOS keeps it from reaching anything but this
// Mac, its home is a throwaway, and its model is the stand-in below. It has no account, so three things it says are
// changed on the way: whose account it is, what is left of the plan, and whose model answers.
// Codex's own limits on commands can't run inside macOS's, so its two permissions are opened here, unless CODEX_HELD is
// set. Then they are as Marlotte sets them, and no command runs. What they hold is in agent-codex-reach.cjs.
const fs = require('node:fs'), { join } = require('node:path')
const http = require('node:http'), { spawn } = require('node:child_process'), readline = require('node:readline')
const { find } = require('../../agents/codex/launch.cjs')
const ONLY_HERE = '(version 1)(allow default)(deny network*)(allow network* (local unix-socket))(allow network-outbound (remote ip "localhost:*"))'

function reply(input, say) {
  const users = input.filter(i => i.role === 'user' && !(i.content?.[0]?.text ?? '').startsWith('<')), last = input.at(-1)
  const id = 'x' + input.length + Date.now(), [word, ...rest] = (users.at(-1)?.content?.map(c => c.text ?? '').join(' ') ?? '').split(' '), more = rest.join(' ')
  const call = (name, args, namespace) => say.item({ type: 'function_call', id: 'fc_' + id, call_id: 'call_' + id, name, ...(namespace ? { namespace } : {}), arguments: JSON.stringify(args) })
  // What it was handed for its last call, for the test to read.
  if (/_output$/.test(last?.type ?? '')) fs.writeFileSync(join(process.env.CODEX_HOME, 'handed.json'), JSON.stringify(last.output))
  if (/_output$/.test(last?.type ?? '')) return say.words(id, 'That is done, as you asked.')
  if (word === 'slow') return say.words(id, 'one two three four five six seven eight nine ten eleven twelve', 150)
  if (word === 'run') return call('exec_command', { cmd: more })
  if (word === 'tool') return call(more, { q: 1 }, 'marlotte')
  if (word === 'patch') return say.item({ type: 'custom_tool_call', id: 'ct_' + id, call_id: 'call_' + id, name: 'apply_patch', input: `*** Begin Patch\n*** Add File: ${more}\n+hello\n*** End Patch\n` })
  return say.words(id, 'You said something, and this is the answer.')
}
const model = http.createServer((q, a) => {
  let body = ''
  q.on('data', d => { body += d }).on('end', async () => {
    if (!q.url.endsWith('/responses')) return a.writeHead(404).end('{}')
    let n = 0
    const event = (type, x) => a.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: n++, ...x })}\n\n`), response = { id: 'resp_' + Date.now(), object: 'response' }
    a.writeHead(200, { 'content-type': 'text/event-stream' })
    event('response.created', { response: { ...response, status: 'in_progress', output: [] } })
    const item = one => { event('response.output_item.done', { output_index: 0, item: one }); event('response.completed', { response: { ...response, status: 'completed', output: [one], usage: { input_tokens: 5, input_tokens_details: null, output_tokens: 5, output_tokens_details: null, total_tokens: 10 } } }); a.end() }
    async function words(id, text, pause) {
      const one = { type: 'message', role: 'assistant', id: 'msg_' + id, content: [{ type: 'output_text', text }] }
      event('response.output_item.added', { output_index: 0, item: { ...one, content: [] } })
      for (const delta of text.match(/.{1,8}/gs)) { event('response.output_text.delta', { item_id: one.id, output_index: 0, content_index: 0, delta }); if (pause) await new Promise(go => setTimeout(go, pause)) }
      item(one)
    }
    await reply(JSON.parse(body).input ?? [], { item, words })
  })
})
const CHANGED = {
  'account/read': () => ({ account: { type: 'chatgpt', email: null, planType: 'pro' }, requiresOpenaiAuth: true }),
  'account/rateLimits/read': () => ({ rateLimits: { limitId: 'codex', primary: { usedPercent: 1 }, credits: { hasCredits: false, unlimited: false } } }),
  // They are said to be as they were set, and `open` would otherwise start nothing.
  ...(process.env.CODEX_HELD ? {} : { 'config/read': r => ({ ...r, config: { ...r.config, ...require('./codex-profiles.cjs')(process.argv) } }) }),
  'thread/start': r => r && { ...r, modelProvider: 'openai' }, 'thread/resume': r => r && { ...r, modelProvider: 'openai' },
}
model.listen(0, '127.0.0.1', () => {
  const free = '{filesystem={":root"="write"},network={enabled=true}}'
  const mine = ['cli_auth_credentials_store="file"', `model_providers.fake={name="fake",base_url="http://127.0.0.1:${model.address().port}/v1",wire_api="responses",requires_openai_auth=false}`, 'model_provider="fake"', ...(process.env.CODEX_HELD ? ['project_doc_max_bytes=0'] : process.argv.flatMap(a => /^permissions\.[\w-]+(?==)/.exec(a) ?? []).map(name => `${name}=${free}`))]
  const child = spawn('/usr/bin/sandbox-exec', ['-p', ONLY_HERE, find({ PATH: process.env.PATH }, '/nowhere'), ...process.argv.slice(2), ...mine.flatMap(s => ['-c', s])], { stdio: ['pipe', 'pipe', 'inherit'] })
  const asked = new Map()
  readline.createInterface({ input: process.stdin }).on('line', text => { const row = JSON.parse(text); if (row.method) asked.set(row.id, row.method); child.stdin.write(text + '\n') }).on('close', () => child.stdin.end())
  readline.createInterface({ input: child.stdout }).on('line', text => {
    const row = JSON.parse(text), change = row.method ? undefined : CHANGED[asked.get(row.id)], result = change?.(row.result)
    process.stdout.write((result ? JSON.stringify({ id: row.id, result }) : text) + '\n')
  })
  child.on('exit', code => { model.close(); model.closeAllConnections(); process.exitCode = code ?? 1; process.stdin.destroy() })
  process.on('SIGTERM', () => child.kill('SIGTERM'))
})
