'use strict'
// A tools server with only the two that save a Page and one that takes a plan, answering as tools-server.cjs does. No Engine.
const say = x => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...x }) + '\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) return
  const page = method === 'tools/call' && (params.name === 'page_make' ? 'pg_new' : params.name === 'voyage_plan' ? 'planned' : params.arguments.page)
  say({ id, result: method === 'initialize' ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'marlotte', version: '1' } }
    : method === 'tools/list' ? { tools: ['page_make', 'page_save', 'voyage_plan'].map(name => ({ name, description: name, inputSchema: { type: 'object' } })) }
    : page === 'pg_lost' ? { isError: true, content: [{ type: 'text', text: 'There is no such Page.' }] }
    : page ? { content: [{ type: 'text', text: JSON.stringify({ page, revision: 2 }) }] } : {} })
})
