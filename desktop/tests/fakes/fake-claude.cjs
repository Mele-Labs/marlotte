#!/usr/bin/env node
'use strict'
// A stand-in for the claude CLI in stream-json mode, for the supervisor tests.
// It reads stdin lines and replays the synthetic fixtures in
// ../fixtures/first-mate. The first user message names the scenario:
// "scenario <name>". It opens no socket and writes no file, except that the
// escape scenario writes its grandchild's pid to $TMPDIR/escape.pid and the
// heard scenario each answer it hears to $TMPDIR/heard.jsonl. The cli
// scenario runs fake-marlotte.cjs.
const fs = require('node:fs')
const { join } = require('node:path')
const { execFileSync, spawn } = require('node:child_process')

const lines = name => fs.readFileSync(join(__dirname, '..', 'fixtures', 'first-mate', name + '.jsonl'), 'utf8').split('\n').filter(Boolean)
// The session of the last init written, which a later turn's init repeats.
let session
const out = x => {
  const line = typeof x === 'string' ? x : JSON.stringify(x)
  if (line.includes('"subtype":"init"')) session = JSON.parse(line).session_id
  process.stdout.write(line + '\n')
}
const SESSION = '00000000-0000-4000-8000-0000000000f1'
const init = (mode = 'default', session = SESSION) => out({ type: 'system', subtype: 'init', session_id: session, model: 'example-model', permissionMode: mode })
const text = t => out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } })
const result = (error = false) => out({ type: 'result', is_error: error, duration_ms: 1, session_id: SESSION })
const ask = id => out({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'true # CANARY-fm-5e1d' }, tool_use_id: `toolu-${id}` } })
const alive = () => setInterval(() => {}, 1000)

let scenario, onAnswer, onInterrupt = () => result(true), onEnd = () => process.exit(0)
// A later turn: init repeats at the start of every turn, as A0 saw.
let next = () => { init('default', session); text('again'); result() }

const scenarios = {
  // turn.jsonl up to the permission request, then the rest once answered.
  turn() {
    const all = lines('turn')
    const at = all.findIndex(l => l.includes('"can_use_tool"'))
    all.slice(0, at + 1).forEach(l => out(l))
    onAnswer = () => all.slice(at + 1).forEach(l => out(l))
  },
  // What this process was given, as assistant text.
  env() {
    init()
    text(JSON.stringify({ argv: process.argv.slice(2), env: process.env, cwd: process.cwd() }))
    result()
  },
  bypass() { lines('bypass').forEach(l => out(l)); alive() },
  duplicate() { lines('duplicate-permission').forEach(l => out(l)); alive() },
  hold() { init(); ask('req-fake-1'); ask('req-fake-2') },
  crash() {
    init()
    process.stderr.write('debug: starting\n')
    process.stderr.write(`fatal: token=CANARY-fm-5e1d key sk-ant-CANARY-fm-5e1d-0000000000 in ${process.env.HOME}/x\n`,
      () => process.exit(7))
  },
  flood() {
    init()
    const chunk = 'x'.repeat(64 * 1024) + '\n'
    for (let i = 0; i < 32; i++) process.stderr.write(chunk)
    process.stderr.write('last line CANARY-fm-5e1d-AAAAAAAAAAAAAAAAAAAAAAAA\n', () => process.exit(1))
  },
  quiet() { init(); result() },
  // Runs the stub CLI with no flag, as a child's unflagged `marlotte threads
  // list` would, and says what it chose.
  cli() {
    init()
    let said
    try {
      said = execFileSync(process.execPath, [join(__dirname, 'fake-marlotte.cjs'), 'threads', 'list'], { encoding: 'utf8' })
    } catch (error) { said = error.stdout }
    text(said.trim())
    result()
  },
  // Puts the token path, the token and its hash on stderr, then crashes.
  leak() {
    init()
    const file = process.env.MARLOTTE_BINDING_FILE
    const token = fs.readFileSync(file, 'utf8').trim()
    const hash = require('node:crypto').createHash('sha256').update(token).digest('hex')
    process.stderr.write(`binding ${file} real ${fs.realpathSync(file)} token ${token} sha256 ${hash}\n`, () => process.exit(3))
  },
  // Ignores interrupt and the end of stdin; SIGTERM ends it.
  term() { init(); onInterrupt = () => {}; onEnd = () => {}; alive() },
  // Leaves a grandchild in its own process group holding stdout for 8 s,
  // then behaves as quiet.
  escape() {
    init()
    const g = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 8000)'], { detached: true, stdio: ['ignore', 'inherit', 'ignore'] })
    fs.writeFileSync(join(process.env.TMPDIR, 'escape.pid'), String(g.pid))
    g.unref()
    result()
  },
  // Asks, writes down any answer it hears, and ignores interrupt and the end
  // of stdin, so an answer sent late would still be heard; SIGTERM ends it.
  heard() {
    init()
    ask('req-heard-1')
    onAnswer = r => fs.appendFileSync(join(process.env.TMPDIR, 'heard.jsonl'), JSON.stringify(r) + '\n')
    onInterrupt = () => {}; onEnd = () => {}
    alive()
  },
  // Asks, then dies at once when the answer arrives.
  allowdie() { init(); ask('req-die-1'); onAnswer = () => process.kill(process.pid, 'SIGKILL') },
  // Sends a control request the host does not serve and reports the response.
  hook() {
    init()
    out({ type: 'control_request', request_id: 'req-hook-1', request: { subtype: 'hook_callback', callback_id: 'cb-1', input: {} } })
    onAnswer = r => { text(JSON.stringify(r)); result() }
  },
  // A0's interrupt with a card pending: the cancel, the ack, the aborted
  // message, the rejected tool, the CLI's note and an aborted result.
  abort() {
    init()
    ask('req-abort-1')
    onInterrupt = x => {
      out({ type: 'control_cancel_request', request_id: 'req-abort-1' })
      out({ type: 'control_response', response: { subtype: 'success', request_id: x.request_id, response: { still_queued: [] } } })
      out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Partial' }] }, aborted: true })
      out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu-1', content: 'The user doesn\'t want to proceed.', is_error: true }] } })
      out({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } })
      out({ type: 'result', subtype: 'error_during_execution', is_error: true, terminal_reason: 'aborted_streaming', duration_ms: 1, session_id: SESSION })
    }
  },
  // Asks, then withdraws the card on its own; a late answer must not go out.
  cancel() {
    init()
    ask('req-cancel-1')
    setTimeout(() => out({ type: 'control_cancel_request', request_id: 'req-cancel-1' }), 50)
    onAnswer = r => { text(JSON.stringify(r)); result() }
    alive()
  },
  // The next turn's init names another session.
  reinit() { init(); result(); next = () => { init('default', '00000000-0000-4000-8000-0000000000f2'); text('again'); result() } },
  // An initialize reply nobody asked for, carrying the account.
  account() {
    init()
    out({ type: 'control_response', response: { subtype: 'success', request_id: 'init-1',
      response: { account: { email: 'CANARY-fm-5e1d@example.invalid', organization: 'CANARY-fm-5e1d Org' }, pid: process.pid } } })
    text('done'); result()
  },
  // Switches to acceptEdits mid-session.
  mode() { init(); out({ type: 'system', subtype: 'status', permissionMode: 'acceptEdits' }); alive() },
  // Ignores interrupt, the end of stdin and SIGTERM.
  stubborn() { init(); onInterrupt = () => {}; onEnd = () => {}; process.on('SIGTERM', () => {}); alive() },
}

let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', d => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1)
    let x
    try { x = JSON.parse(line) } catch { continue }
    if (x.type === 'user') {
      // As Claude Code does, a message with a key goes in the session's own record under it.
      if (x.uuid) {
        const kept = join(process.env.HOME, '.claude', 'projects', 'p')
        fs.mkdirSync(kept, { recursive: true })
        fs.appendFileSync(join(kept, SESSION + '.jsonl'), JSON.stringify({ type: 'user', uuid: x.uuid, message: x.message }) + '\n')
      }
      const t = x.message.content[0].text
      if (scenario === undefined) {
        // The last line, so a briefing notice before it is allowed.
        scenario = t.split('\n').pop().replace(/^scenario /, '')
        scenarios[scenario]()
      } else next()
    } else if (x.type === 'control_response') {
      if (onAnswer) onAnswer(x.response)
    } else if (x.type === 'control_request' && x.request.subtype === 'interrupt') {
      onInterrupt(x)
    }
  }
})
process.stdin.on('end', () => onEnd())
