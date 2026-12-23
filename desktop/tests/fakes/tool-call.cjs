'use strict'
// tool-call.cjs ENTRY TOOL INPUT. Calls one of Marlotte's own tools as Claude Code does: over MCP, from
// the entry tools-main.cjs writes. Prints what it said, and fails when the tool does.
const { spawn } = require('node:child_process')
const [entry, name, input] = process.argv.slice(2), { command, args, env } = JSON.parse(entry)
const child = spawn(command, args, { env: { PATH: '/usr/bin:/bin', ...env }, stdio: ['pipe', 'pipe', 'inherit'] })
const say = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
require('node:readline').createInterface({ input: child.stdout }).on('line', line => {
  const { id, result } = JSON.parse(line)
  if (id === 1) { say({ method: 'notifications/initialized' }); say({ id: 2, method: 'tools/call', params: { name, arguments: JSON.parse(input) } }) }
  if (id === 2) { process.stdout.write(result.content[0].text); process.exitCode = result.isError ? 1 : 0; child.stdin.end() }
})
say({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })
