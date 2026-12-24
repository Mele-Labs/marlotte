'use strict'
// Stands in for the provider, on this Mac only, so the real Claude Code can run a turn with no network,
// login or cost. It answers the same words own-claude.cjs does with the tool calls a model would make.
const http = require('node:http'), { existsSync } = require('node:fs'), { join } = require('node:path')
// A plan written a piece at a time, as a model's input arrives.
const PLAN = exports.PLAN = { voyage: 'reminders', steps: [{ title: 'Draw \u201cthree\u201d versions', outcome: 'You can compare them.' }, { title: 'Build the one you pick', outcome: 'You can open it.' }] }
exports.start = async () => {
  const seen = [], from = [], asked = []
  const server = http.createServer(async (req, res) => {
    const parts = []
    for await (const p of req) parts.push(p)
    if (!/^\/v1\/messages(\?|$)/.test(req.url)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"input_tokens":1}') }
    const body = JSON.parse(Buffer.concat(parts))
    const said = m => typeof m.content === 'string' ? [m.content] : m.content.filter(b => b.type === 'text').map(b => b.text)
    const own = body.messages.filter(m => m.role === 'user').flatMap(said).map(t => (/<(owner-[0-9a-f]{16})>\n([^]*)\n<\/\1>$/.exec(t)?.[2] ?? t).replace(/^\[From Marlotte: this is the owner’s earlier message again[\s\S]*?\]\n\n/, '')).filter(t => /^(Hello|look at the Voyages|change notes|make a file|ask me|take your time|what have I said|send a helper|wait for me|request |From a script|And now\?|Mend the gate|make a Page|save a (?:lost )?Page|plan slowly|read |cat |open note )/.test(t))
    const t = (own.at(-1) ?? '').trim(), last = body.messages.findLast(m => m.role === 'user')
    const results = Array.isArray(last.content) ? last.content.filter(b => b.type === 'tool_result') : []
    const system = JSON.stringify(body.system), cwd = /Primary working directory: ([^\\"]+)/.exec(system + JSON.stringify(body.messages))?.[1] ?? process.cwd()
    seen.push(JSON.stringify(body))
    from.push(req.headers['x-from'])
    // Its sign-in has run out. own-claude.cjs goes by the same file.
    if (existsSync(join(process.env.HOME, 'signed-out'))) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"type":"error","error":{"type":"authentication_error","message":"OAuth token has expired."}}') }
    const file = join(cwd, 'notes.txt'), words = text => [{ type: 'text', text }], use = (name, input) => [{ type: 'tool_use', id: 'toolu_' + seen.length, name, input }]
    const steps = body.messages.slice(body.messages.findLastIndex(m => m.role === 'user' && said(m).some(x => x.includes(t)))).filter(m => m.role === 'assistant').length
    const answer = results.map(b => typeof b.content === 'string' ? b.content : JSON.stringify(b.content)).join()
    let content = words(`You said **${t}**${JSON.stringify(body.messages).includes('"image"') ? ' with 1 picture' : ''}`)
    if (!body.tools?.length) content = words('ok')
    else if (t.startsWith('change notes')) content = [use('Read', { file_path: file }), use('Edit', { file_path: file, old_string: 'two', new_string: 'TWO' })][steps] ?? words('That is all.')
    else if (t.startsWith('make a file')) content = steps ? words('That is all.') : use('Bash', { command: 'touch made && echo made it', description: 'Make a file' })
    else if (t === 'wait for me') content = steps ? words('You are back.') : use('Bash', { command: 'touch waited', description: 'Wait for you' })
    else if (t.startsWith('request ')) content = steps ? words('That is all.') : use(...JSON.parse(t.slice(8)))
    else if (/^(make|save) a (lost )?Page/.test(t)) content = steps ? words('That is the Page.') : t.startsWith('make') ? use('mcp__marlotte__page_make', { title: 'Plan', paragraphs: [] }) : use('mcp__marlotte__page_save', { page: t.includes('lost') ? 'pg_lost' : 'pg_1', revision: 1, paragraphs: [] })
    else if (t.startsWith('look at the Voyages')) content = steps ? words('Those are the Voyages.') : use('mcp__marlotte__voyages', {})
    else if (t.startsWith('ask me')) content = steps ? words('You answered ' + answer) : use('AskUserQuestion', { questions: [{ question: 'Who gets a reminder?', header: 'Who', multiSelect: false, options: [{ label: 'Everyone', description: 'Anyone with a class' }, { label: 'Only people who ask', description: 'They turn it on' }] }] })
    else if (t.startsWith('send a helper')) content = steps ? words('The helper is done.') : use('Agent', { description: 'Change the notes', prompt: 'change notes', subagent_type: 'general-purpose' })
    else if (t.startsWith('read ')) content = steps ? words('It says ' + answer) : use('Read', { file_path: t.slice(5) })
    else if (t.startsWith('open note ')) content = steps ? words('That is the note.') : use('mcp__marlotte__report_read', { report: Number(t.slice(10)) })
    else if (t.startsWith('cat ')) content = steps ? words('It says ' + answer) : use('Bash', { command: t, description: 'Show a file' })
    else if (t.startsWith('what have I said')) content = words(JSON.stringify(body.messages).includes('<earlier-') ? /\n<(earlier-[0-9a-f]{16})>\n([^]*?)\n<\/\1>/.exec(body.messages.flatMap(said).join('\n'))[2] : own.map(x => '- ' + x).join('\n'))
    else if (t.startsWith('plan slowly')) content = [[{ type: 'thinking', thinking: 'What to read first.', signature: 'c2lnbmVk' }, ...use('Read', { file_path: file })], use('mcp__marlotte__voyage_plan', PLAN)][steps] ?? words('The plan has two steps.')
    const slow = t.startsWith('take your time'), slowly = t.startsWith('plan slowly')
    if (slow) content = words('One thing after another. '.repeat(40))
    const stop_reason = content.at(-1).type === 'tool_use' ? 'tool_use' : 'end_turn'
    const message = { id: 'msg_' + seen.length, type: 'message', role: 'assistant', model: body.model, content, stop_reason, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
    if (!body.stream) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(message)) }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    const send = (type, x) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...x })}\n\n`)
    send('message_start', { message: { ...message, content: [], stop_reason: null } })
    for (const [index, b] of content.entries()) {
      send('content_block_start', { index, content_block: b.type === 'text' ? { type: 'text', text: '' } : b.type === 'thinking' ? { type: 'thinking', thinking: '', signature: '' } : { ...b, input: {} } })
      if (b.type === 'text') for (const text of b.text.match(/[\s\S]{1,9}/g)) { send('content_block_delta', { index, delta: { type: 'text_delta', text } }); if (slow) await new Promise(go => setTimeout(go, 40)) }
      else if (b.type === 'thinking') { await new Promise(go => setTimeout(go, 300)); send('content_block_delta', { index, delta: { type: 'thinking_delta', thinking: b.thinking } }); send('content_block_delta', { index, delta: { type: 'signature_delta', signature: b.signature } }) }
      else for (const partial_json of slowly ? JSON.stringify(b.input).match(/[\s\S]{1,24}/g) : [JSON.stringify(b.input)]) { send('content_block_delta', { index, delta: { type: 'input_json_delta', partial_json } }); if (slowly) await new Promise(go => setTimeout(go, 120)) }
      send('content_block_stop', { index })
    }
    send('message_delta', { delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 1 } })
    send('message_stop', {})
    res.end()
  })
  // Asked to be a proxy, it says no.
  server.on('connect', (req, socket) => { asked.push(req.url); socket.on('error', () => {}); socket.end('HTTP/1.1 403 No\r\n\r\n') })
  await new Promise(go => server.listen(0, '127.0.0.1', go))
  return { url: 'http://127.0.0.1:' + server.address().port, seen, from, asked, close: () => { server.closeAllConnections(); server.close() } }
}
