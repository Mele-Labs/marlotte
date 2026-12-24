'use strict'
// Runs an agent the way a conversation's host does, and keeps what it said, for agent-codex*.cjs.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict')
const { spawn } = require('node:child_process'), readline = require('node:readline')
const { agents: { codex } } = require('../../agents/index.cjs')

const real = process.env.CODEX_REAL === '1'
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-codex-')))
const program = path.join(base, 'codex'), running = new Set()
fs.writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "${path.join(__dirname, real ? 'codex-offline.cjs' : 'own-codex.cjs')}" "$@"\n`, { mode: 0o700 })
const wait = ms => new Promise(go => setTimeout(go, ms))
let n = 0
const place = world => {
  const dir = path.join(base, `c${++n}`), at = { dir, home: path.join(dir, 'codex-home'), folder: path.join(dir, 'project') }
  for (const d of [at.home, at.folder]) fs.mkdirSync(d, { recursive: true })
  const set = x => fs.writeFileSync(path.join(at.home, 'fake.json'), JSON.stringify(x))
  if (world) set(world)
  return { ...at, set, rows: name => fs.existsSync(path.join(at.home, name)) ? fs.readFileSync(path.join(at.home, name), 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [] }
}
async function start(at, { env = {}, launch = {}, ...options } = {}) {
  const how = codex.launch({ env: { PATH: process.env.PATH, HOME: at.dir, CODEX_HOME: at.home, ...env }, ...launch })
  const child = spawn(program, how.args, { cwd: at.folder, env: how.env, stdio: ['pipe', 'pipe', 'pipe'] })
  running.add(child)
  const events = []
  let errors = '', seen = 0
  child.stderr.on('data', d => { errors += d })
  child.stdin.on('error', () => {})
  const it = codex.connect({ write: text => child.stdin.write(text), on: e => events.push(e), folder: at.folder, instructions: 'YOU-ARE-THE-ENGINEER', wait: real ? 20_000 : 2000, pause: 5, ...options })
  readline.createInterface({ input: child.stdout }).on('line', it.line)
  const over = new Promise(go => child.once('close', code => { running.delete(child); it.ended(); go(code) }))
  const me = {
    it, child, events, how, at, errors: () => errors, over,
    of: kind => events.filter(e => e.kind === kind),
    // The next event of this kind that hasn't been waited for.
    async next(kind, test = () => true) {
      for (let i = 0; i < (real ? 1200 : 240); i++) {
        const k = events.findIndex((e, j) => j >= seen && e.kind === kind && test(e))
        if (k >= 0) { seen = k + 1; return events[k] }
        await wait(25)
      }
      assert.fail(`waited for ${kind}, with ${JSON.stringify(events.slice(seen))}: ${errors}`)
    },
    async say(text, id = `m${++n}`) { return { id, ...await it.send({ id, text }) } },
    close: () => { child.stdin.end(); return over },
    kill: () => { child.kill('SIGKILL'); return over },
  }
  me.opened = await it.open()
  return me
}
// Each ends by itself once nothing can be said to it. The real one may still be writing its record until then.
async function clean() {
  await Promise.all([...running].map(c => new Promise(go => { c.once('close', go); c.stdin.end(); setTimeout(() => c.kill('SIGKILL'), 3000).unref() })))
  fs.rmSync(base, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

module.exports = { place, start, clean, wait, real }
