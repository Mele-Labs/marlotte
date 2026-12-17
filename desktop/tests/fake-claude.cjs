#!/usr/bin/env node
'use strict'
// A stand-in for the claude CLI in stream-json mode, for the supervisor tests.
// It reads stdin lines and replays the synthetic fixtures in
// fixtures/first-mate. The first user message names the scenario:
// "scenario <name>". It writes no file and opens no socket. The cli scenario
// runs fake-marlotte.cjs.
const fs = require('node:fs')
const { join } = require('node:path')
const { execFileSync } = require('node:child_process')

const lines = name => fs.readFileSync(join(__dirname, 'fixtures', 'first-mate', name + '.jsonl'), 'utf8').split('\n').filter(Boolean)
const out = x => process.stdout.write((typeof x === 'string' ? x : JSON.stringify(x)) + '\n')
const SESSION = '00000000-0000-4000-8000-0000000000f1'
const init = (mode = 'default') => out({ type: 'system', subtype: 'init', session_id: SESSION, model: 'example-model', permissionMode: mode })
const text = t => out({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: t }] } })
const result = (error = false) => out({ type: 'result', is_error: error, duration_ms: 1, session_id: SESSION })
const ask = id => out({ type: 'control_request', request_id: id, request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'true # CANARY-fm-5e1d' } } })
const alive = () => setInterval(() => {}, 1000)

let scenario, onAnswer, onInterrupt = () => result(true), onEnd = () => process.exit(0)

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
      const t = x.message.content[0].text
      if (scenario === undefined) {
        // The last line, so a briefing notice before it is allowed.
        scenario = t.split('\n').pop().replace(/^scenario /, '')
        scenarios[scenario]()
      } else { text('again'); result() }
    } else if (x.type === 'control_response') {
      if (onAnswer) onAnswer(x.response)
    } else if (x.type === 'control_request' && x.request.subtype === 'interrupt') {
      onInterrupt()
    }
  }
})
process.stdin.on('end', () => onEnd())
