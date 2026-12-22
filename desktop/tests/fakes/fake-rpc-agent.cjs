#!/usr/bin/env node
'use strict'
// A second agent for tests/crew-supervisor.cjs, shaped like a JSON-RPC
// app-server: the host speaks first (initialize), the agent asks for
// approval by request, and a turn ends with a notification. Not Codex's
// real wire: only its shape. argv[2] picks the behaviour.
const mode = process.argv[2] || 'normal'
const say = x => process.stdout.write(JSON.stringify(x) + '\n')
if (mode === 'stubborn') { process.on('SIGTERM', () => {}); setInterval(() => {}, 1000) }
let buf = ''
process.stdin.on('data', d => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1)
    const m = JSON.parse(line)
    if (m.method === 'initialize') { if (mode !== 'mute') say({ id: m.id, result: { userAgent: mode === 'bad-init' ? 'someone-else/1' : 'fake-rpc/1' } }) }
    else if (m.method === 'turn/start') {
      if (m.params.text.includes('approve')) say({ id: 'ap1', method: 'item/approval', params: { command: 'ls' } })
      else if (m.params.text.includes('unserved')) say({ id: 'un1', method: 'item/unknown', params: {} })
      else say({ method: 'turn/completed', params: { text: m.params.text } })
    } else if (m.id === 'ap1') say({ method: 'turn/completed', params: { decision: m.result.decision } })
    else if (m.id === 'un1') say({ method: 'turn/completed', params: { error: m.error.code } })
    else if (m.method === 'turn/interrupt') say({ method: 'turn/completed', params: { interrupted: true } })
  }
})
process.stdin.on('end', () => { if (mode !== 'stubborn') process.exit(0) })
