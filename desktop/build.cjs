// Development-only owner port. One enrolled writer and one pending request.
// A receipt must match the intent saved before transmission, including on reopen.
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { createHash, randomBytes } = require('node:crypto')
const { spawn } = require('node:child_process')
const nonce = () => randomBytes(16).toString('hex')
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
function safe(file, dir) {
  const st = fs.lstatSync(file)
  assert(fs.realpathSync(file) === file && st.uid === process.getuid() && !(st.mode & 0o077))
  assert(dir ? st.isDirectory() : st.isFile() && st.nlink === 1 && st.size <= 2048)
}
function save(dir, name, value) {
  const fd = fs.openSync(path.join(dir, name), 'wx', 0o600)
  try {
    fs.writeFileSync(fd, JSON.stringify(value))
    fs.fsyncSync(fd)
  } finally {
    fs.closeSync(fd)
  }
  const parent = fs.openSync(dir, 'r')
  try {
    fs.fsyncSync(parent)
  } finally {
    fs.closeSync(parent)
  }
}
function load(dir, name) {
  const file = path.join(dir, name)
  safe(file, false)
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}
function project(dir, scope, s, objective) {
  assert(typeof objective === 'string' && objective.trim() && objective.length <= 1024)
  assert(s.scope === scope && s.ship === 'Marlotte' && s.voyage === 'Build Marlotte')
  const head = s.head
  assert(
    [0, 1, 2].includes(head) && s.approved === (head === 2) && s.plan === (head === 0 ? null : 1),
  )
  assert(
    Array.isArray(s.steps) &&
      (head ? s.steps.length > 0 && s.steps.length <= 32 : s.steps.length === 0),
  )
  const ids = new Set()
  const steps = s.steps.map(({ id, title, owner, dependsOn }) => {
    for (const text of [id, title, owner])
      assert(typeof text === 'string' && text.trim() && text.length <= 240)
    assert(!ids.has(id) && Array.isArray(dependsOn) && dependsOn.every((d) => ids.has(d)))
    ids.add(id)
    return { id, title, owner, dependsOn }
  })
  assert(Array.isArray(s.receipts) && s.receipts.length === head)
  for (const [i, op] of ['start', 'approve'].entries()) {
    if (i >= head) {
      assert(!fs.existsSync(path.join(dir, op)))
      continue
    }
    const { id } = s.receipts[i]
    assert(/^[0-9a-f]{32}$/.test(id))
    assert.deepEqual(s.receipts[i], { op, id, head: i + 1 })
    assert.deepEqual(load(dir, op), { op, id, scope, head: i, ...(i ? { plan: 1 } : {}) })
  }
  return {
    head,
    name: s.voyage,
    goal: objective,
    busy: false,
    artifacts: [],
    build: { approved: s.approved, revision: s.plan, steps },
  }
}
async function connect(pkg, changed) {
  const {
    base,
    buildPlan: { engine, digest: pin },
  } = pkg
  safe(base, true)
  assert(
    path.isAbsolute(engine) && fs.realpathSync(engine) === engine && fs.statSync(engine).isFile(),
  )
  assert(!(fs.statSync(engine).mode & 0o022) && digest(engine) === pin)
  const dir = path.join(base, 'build-session')
  const fresh = !fs.existsSync(path.join(base, 'build-enrollment'))
  if (fresh) {
    assert(!fs.existsSync(dir))
    save(base, 'build-enrollment', { scope: nonce(), pin })
    fs.mkdirSync(dir, { mode: 0o700 })
  }
  safe(dir, true)
  const enrollment = load(base, 'build-enrollment')
  const { scope } = enrollment
  assert(enrollment.pin === pin && /^[a-f0-9]{32}$/.test(scope))
  const db = path.join(dir, 'store')
  if (!fresh) safe(db, true)
  const proc = spawn(engine, [fresh ? 'create' : 'open', db, scope], {
    cwd: dir,
    env: { HOME: dir, TMPDIR: dir, PATH: '/usr/bin:/bin' },
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  let pending,
    buffer = '',
    held = false,
    closing = false,
    ended = false
  const exited = new Promise((resolve) =>
    proc.once('close', (code) => {
      ended = true
      if (!closing || pending) lose()
      resolve(code)
    }),
  )
  function lose() {
    if (held) return
    held = true
    pending?.finish(null)
    proc.stdin.end()
    if (!closing) changed()
  }
  proc.once('error', lose)
  proc.stdin.on('error', lose)
  proc.stdout.on('error', lose)
  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (chunk) => {
    buffer += chunk
    if (!pending || buffer.length > 65536) return lose()
    if (!buffer.includes('\n')) return
    try {
      assert(buffer.indexOf('\n') === buffer.length - 1)
      const reply = JSON.parse(buffer)
      buffer = ''
      assert(reply.ok === true && reply.replayed === false)
      const value = project(dir, scope, reply.state, reply.objective)
      if (pending.expected !== undefined) assert.equal(value.head, pending.expected)
      pending.finish(value)
    } catch {
      lose()
    }
  })
  function ask(input, expected) {
    assert(!pending && !held && !closing)
    return new Promise((resolve) => {
      const timer = setTimeout(lose, 8000)
      pending = {
        expected,
        finish(value) {
          clearTimeout(timer)
          pending = undefined
          resolve(value)
        },
      }
      proc.stdin.write(JSON.stringify(input) + '\n')
    })
  }
  let state = await ask({ op: 'read' })
  return {
    read: () => (held || closing ? null : state),
    async act(op, head) {
      if (
        held ||
        closing ||
        pending ||
        state?.head !== head ||
        !((op === 'start' && head === 0) || (op === 'approve' && head === 1))
      )
        return false
      try {
        const intent = { op, scope, id: nonce(), head, ...(op === 'approve' ? { plan: 1 } : {}) }
        save(dir, op, intent)
        const next = await ask(intent, head + 1)
        if (!next || held) return false
        state = next
        // The sole window reads the committed projection when its command resolves.
        return true
      } catch {
        lose()
        return false
      }
    },
    async close() {
      closing = true
      if (!ended) proc.stdin.end()
      const timer = setTimeout(() => {
        if (!ended) proc.kill('SIGKILL')
      }, 9000)
      try {
        const code = await exited
        assert(!held && code === 0)
      } finally {
        clearTimeout(timer)
      }
    },
  }
}
exports.open = async function open(pkg, handle, broadcast) {
  const port = await connect(pkg, () => broadcast('voyage-changed')).catch(() => null)
  handle('voyage-read', () => port?.read() ?? null)
  handle('voyage-action', (_, ...args) => (args.length === 2 && port ? port.act(...args) : false))
  return { dismiss() {}, close: () => port?.close() }
}
