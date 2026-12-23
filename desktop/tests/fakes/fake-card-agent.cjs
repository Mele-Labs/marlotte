'use strict'
// A synthetic agent for tests/permission-cards.cjs. Not a CLI and not a provider.
// Each owner turn names one request from requests.json in the worktree. It asks
// for that, waits for one answer, writes down every line it was sent, and does
// the Write or Edit it asked for only when the answer allows it.
const fs = require('node:fs')

const SESSION = '00000000-0000-4000-8000-0000000000a6'

function run(tool, input) {
  if (tool === 'Write') return fs.writeFileSync(input.file_path, input.content)
  const was = fs.readFileSync(input.file_path, 'utf8')
  fs.writeFileSync(input.file_path, input.replace_all === true ? was.split(input.old_string).join(input.new_string)
    : was.replace(input.old_string, () => input.new_string))
}

function main() {
  const say = row => console.log(JSON.stringify(row))
  let text = '', asked, seq = 0
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', chunk => {
    text += chunk
    for (let i; (i = text.indexOf('\n')) >= 0;) {
      const row = JSON.parse(text.slice(0, i))
      text = text.slice(i + 1)
      fs.appendFileSync('received.jsonl', JSON.stringify(row) + '\n')
      if (row.type === 'user') {
        const words = row.message.content, name = typeof words === 'string' ? words : words.map(b => b.text).join('')
        asked = { id: 'tu_' + ++seq, request: 'rq_' + seq, ...JSON.parse(fs.readFileSync('requests.json', 'utf8'))[name] }
        say({ type: 'system', subtype: 'init', session_id: SESSION, model: 'fixture', permissionMode: 'default', cwd: process.cwd(),
          sandbox_enabled: true, apiKeySource: 'none', tools: ['Read', 'Edit', 'Write'], mcp_servers: [], plugins: [] })
        say({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: asked.id, name: asked.tool, input: asked.input }] } })
        say({ type: 'control_request', request_id: asked.request, request: { subtype: 'can_use_tool', tool_name: asked.tool,
          input: asked.input, ...(asked.anonymous ? {} : { tool_use_id: asked.id }) } })
      } else if (row.type === 'control_response' && asked) {
        const allowed = row.response.response.behavior === 'allow'
        if (allowed) run(asked.tool, asked.input)
        say({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: asked.id, is_error: !allowed, content: allowed ? 'done' : 'denied' }] } })
        say({ type: 'result', is_error: false, duration_ms: 1, session_id: SESSION })
        asked = undefined
      }
    }
  })
}

module.exports = { main }
