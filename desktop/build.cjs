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
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
function stagedReview(pkg) {
  const pin = pkg.buildPlan.review
  if (!pin) return
  const bytes = fs.readFileSync(path.join(__dirname, 'review.json'))
  assert(bytes.length <= 480 * 1024 && sha(bytes) === pin.digest)
  const body = JSON.parse(bytes)
  const { assignment, snapshot, step, inputDigest, report, evidence } = body
  assert.deepEqual(body, { assignment, snapshot, step, inputDigest, report, evidence })
  assert(inputDigest === pin.inputDigest && /^[a-f0-9]{64}$/.test(inputDigest))
  assert(assignment === 'architecture-recovery' && step === 'architecture')
  assert(snapshot === '01d20f6addb7b507a9002f59a49ece4d6589487b')
  assert(Array.isArray(report.findings) && Array.isArray(report.limits))
  for (const text of [report.summary, ...report.findings, ...report.limits])
    assert(typeof text === 'string' && text.trim() && Buffer.byteLength(text) <= 4096)
  assert(Array.isArray(evidence) && evidence.length && evidence.length <= 8)
  let total = 0
  const names = new Set()
  for (const { name, base64 } of evidence) {
    assert(typeof name === 'string' && /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/.test(name))
    assert(name.length <= 128 && !names.has(name.toLowerCase()))
    names.add(name.toLowerCase())
    const data = Buffer.from(base64, 'base64')
    total += data.length
    assert(total <= 256 * 1024 && data.toString('base64') === base64)
  }
  return { body, digest: pin.digest }
}

function returnedFiles(result, manifest) {
  const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' }
  const files = result.evidence.map(({ name, base64 }) => {
    const bytes = Buffer.from(base64, 'base64')
    const type = types[name.split('.').pop()] || 'application/octet-stream'
    return { name, bytes, sha256: sha(bytes), size: bytes.length, type }
  })
  const groups = []
  const hasIndex = files.some(f => f.name === 'index.html')
  for (const f of files) {
    if (hasIndex && ['text/css', 'text/javascript'].includes(f.type)) continue
    const active = f.name === 'index.html'
    const plain = /\.(txt|md)$/i.test(f.name)
    groups.push({
      index: groups.length, attempt: result.id, manifest, worker: 'architecture',
      step: result.step, generation: null, status: 'intact', candidate: result.snapshot,
      revision: 'Plan 1', title: active ? 'Recovery walkthrough' : f.name,
      kind: active ? 'interactive' : plain ? 'text' : 'opaque',
      files: active ? files.filter(x => x === f || ['text/css','text/javascript'].includes(x.type)) : [f],
    })
  }
  return groups
}

function project(dir, scope, s, objective, review, result, controls, view, automatic) {
  assert(typeof objective === 'string' && objective.trim() && objective.length <= 1024)
  assert(s.scope === scope && s.ship === 'Marlotte' && s.voyage === 'Build Marlotte')
  const head = s.head
  assert(
    Number.isInteger(head) && head >= 0 && head <= (controls ? 7 : 3) && s.approved === (head >= 2) && s.plan === (head === 0 ? null : 1),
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
  // A decision saved before transmission that the Engine never recorded stays visible
  // and can be recorded once with the same ID. Anything else unmatched is held.
  let unmatched, hold
  if (fs.existsSync(path.join(dir, 'hold'))) {
    hold = load(dir, 'hold')
    assert(['start', 'approve', 'import'].includes(hold.op) && /^[0-9a-f]{32}$/.test(hold.id) &&
      ['conflict', 'stale'].includes(hold.error))
  }
  for (const [i, op] of ['start', 'approve', 'import'].entries()) {
    if (i >= head) {
      if (i === head && fs.existsSync(path.join(dir, op))) {
        const saved = load(dir, op)
        assert(/^[0-9a-f]{32}$/.test(saved.id))
        const intent = { op, id: saved.id, scope, head: i, ...(i ? { plan: 1 } : {}) }
        assert(op !== 'import' || review)
        assert.deepEqual(saved, op === 'import' ? { ...intent, digest: review.digest } : intent)
        unmatched = intent
      } else assert(!fs.existsSync(path.join(dir, op)))
      continue
    }
    const { id } = s.receipts[i]
    assert(/^[0-9a-f]{32}$/.test(id))
    assert.deepEqual(s.receipts[i], { op, id, head: i + 1 })
    const intent = { op, id, scope, head: i, ...(i ? { plan: 1 } : {}) }
    if (op === 'import') {
      assert(review)
      assert.deepEqual(load(dir, op), { ...intent, digest: review.digest })
      assert.deepEqual(result, { ...intent, ...review.body, origin: 'external', verified: false })
    } else assert.deepEqual(load(dir, op), intent)
  }
  assert((head >= 3) === (result !== undefined))
  assert(controls || view === undefined)
  const followup = controls?.project(dir, scope, s, result, view, load, automatic)
  if (review) assert(steps.length === 0 || steps[0].id === review.body.step)
  const files = result ? returnedFiles(result, review.digest) : []
  const artifacts = files.map(item => ({
    ...item, files: item.files.map(({ name, size, sha256 }) => ({ name, size, sha256 })),
  }))
  const receipt = result && {
    id: result.id, report: result.report, inputDigest: result.inputDigest,
    assignment: result.assignment, step: result.step, snapshot: result.snapshot,
  }
  return { files, result, state: {
    head,
    name: s.voyage,
    goal: objective,
    busy: false,
    artifacts,
    build: { approved: s.approved, revision: s.plan, steps,
      ...(review && head === 2 ? { available: true } : {}),
      ...(receipt ? { receipt } : {}),
      ...(followup ? { followup } : {}),
      ...(automatic ? { automatic } : {}),
      ...(hold ? { hold: { op: hold.op, id: hold.id } }
        : unmatched ? { unmatched: { op: unmatched.op, id: unmatched.id } } : {}),
    },
  }, unmatched, hold }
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
  const review = stagedReview(pkg)
  const mode = pkg.buildPlan.followup
  const automatic = mode === 'auto-v1'
  assert(mode === undefined || ((mode === 'followup-v1' || automatic) && review))
  const controls = mode ? require('./followup.cjs') : undefined
  const dir = path.join(base, 'build-session')
  const fresh = !fs.existsSync(path.join(base, 'build-enrollment'))
  if (fresh) {
    assert(!fs.existsSync(dir))
    save(base, 'build-enrollment', { scope: nonce(), pin, ...(mode ? {mode} : {}), ...(review ? { review: review.digest } : {}) })
    fs.mkdirSync(dir, { mode: 0o700 })
  }
  safe(dir, true)
  const enrollment = load(base, 'build-enrollment')
  const { scope } = enrollment
  assert.equal(enrollment.mode, mode)
  assert(enrollment.review === review?.digest)
  assert(enrollment.pin === pin && /^[a-f0-9]{32}$/.test(scope))
  const db = path.join(dir, 'store')
  if (!fresh) safe(db, true)
  const proc = spawn(engine, [fresh ? 'create' : 'open', db, scope, ...(review ? [review.body.inputDigest] : []), ...(mode ? [mode] : [])], {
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
    if (!pending || buffer.length > (review ? 524288 : 65536)) return lose()
    if (!buffer.includes('\n')) return
    try {
      assert(buffer.indexOf('\n') === buffer.length - 1)
      const reply = JSON.parse(buffer)
      buffer = ''
      if (pending.reconcile && reply.ok === false && ['conflict', 'stale'].includes(reply.error)) {
        // The Engine refused the saved decision. Keep both records and hold every reopen.
        save(dir, 'hold', { op: pending.reconcile.op, id: pending.reconcile.id, error: reply.error })
        return lose()
      }
      assert(reply.ok === true && (reply.replayed === false || (pending.reconcile && reply.replayed === true)))
      const value = project(dir, scope, reply.state, reply.objective, review, reply.assignmentReturn, controls, reply.followup, automatic)
      if (pending.expected !== undefined) assert.equal(value.state.head, pending.expected)
      pending.finish(value)
    } catch {
      lose()
    }
  })
  function ask(input, expected, reconcile) {
    assert(!pending && !held && !closing)
    return new Promise((resolve) => {
      const timer = setTimeout(lose, 8000)
      pending = {
        expected,
        reconcile,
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
  let deciding = false
  function read() {
    if (held || closing || !state) return null
    const f = state.state.build.followup
    if (f && controls.expired(f)) f.phase = 'expired'
    return state.state
  }
  return {
    read,
    file(attempt, manifest, index) {
      assert(!held && !closing && Number.isSafeInteger(index))
      const item = state.files[index]
      assert(item && item.attempt === attempt && item.manifest === manifest)
      return item
    },
    async act(op, head, sender) {
      if (deciding || pending || !read() || state.state.head !== head) return false
      if (controls && head >= 3) {
        deciding = true
        try {
          const intent = await controls.prepare(sender, op, state, scope, nonce())
          if (!intent) return op === 'grant' && head === 4 ? 'cancelled' : false
          if (!read() || state.state.head !== head || sender.isDestroyed()) return false
          if (head === 5 && state.state.build.followup.phase !== 'granted') return false
          // Dispatch and revocation compete for the same exclusive slot.
          save(dir, head === 5 ? 'release' : intent.op, intent)
          const next = await ask(intent, op === 'dispatch' ? 7 : head + 1)
          if (!next || held) return false
          state = next
          return true
        } catch {
          lose()
          return false
        } finally {
          deciding = false
        }
      }
      if (state?.hold) return false
      if (op === 'reconcile') {
        // Send the saved decision with its saved ID. The Engine records it once,
        // or replays the record it already holds. No new decision is made.
        const intent = state?.unmatched
        if (held || closing || pending || !intent || state.state.head !== head || intent.head !== head) return false
        try {
          const importing = intent.op === 'import'
          const next = await ask(importing ? { ...intent, ...review.body } : intent,
            importing && automatic ? 4 : head + 1, intent)
          if (!next || held) return false
          state = next
          return true
        } catch {
          lose()
          return false
        }
      }
      if (
        state?.unmatched ||
        held ||
        closing ||
        pending ||
        state?.state.head !== head ||
        !((op === 'start' && head === 0) || (op === 'approve' && head === 1) || (op === 'import' && head === 2 && review))
      )
        return false
      try {
        const intent = { op, scope, id: nonce(), head, ...(op !== 'start' ? { plan: 1 } : {}) }
        const importing = op === 'import'
        save(dir, op, importing ? { ...intent, digest: review.digest } : intent)
        const next = await ask(importing ? { ...intent, ...review.body } : intent, importing && automatic ? 4 : head + 1)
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
exports.open = async function open(pkg, handle, broadcast, attended) {
  let panel, accountBusy = false, actionBusy = false
  const changed = () => broadcast('voyage-changed')
  let view, opening
  function dismiss() {
    if (opening) opening.cancelled = true
    view?.close()
  }
  const port = await connect(pkg, () => {
    dismiss()
    broadcast('voyage-changed')
  }).catch(() => null)
  if (port && pkg.buildPlan.followup === 'auto-v1') {
    panel = require('./agent-accounts.cjs').accounts(pkg.buildPlan.images, changed, attended)
  }
  handle('voyage-read', () => {
    const state = port?.read()
    if (!state) return null
    return panel ? {...state, build:{...state.build, accounts:panel.read()}} : state
  })
  handle('voyage-action', async (sender, ...args) => {
    if (args.length !== 2 || !port || opening || view || accountBusy || actionBusy) return false
    actionBusy = true
    try { return await port.act(args[0], args[1], sender) }
    finally { actionBusy = false }
  })
  handle('account-action', async (sender, ...args) => {
    if (args.length !== 2 || !panel || accountBusy || actionBusy || opening || view) return false
    const [op, head] = args
    if (!Number.isSafeInteger(head)) return false
    accountBusy = true
    try {
      return await panel.act(sender, op, () => port.read()?.head === head && !view && !opening)
    } finally { accountBusy = false }
  })
  if (pkg.buildPlan.review) {
    handle('voyage-close', dismiss)
    handle('voyage-file', async (sender, ...args) => {
      const [op, attempt, manifest, index] = args
      assert(args.length === 4 && !view && !opening && !accountBusy)
      const item = port.file(attempt, manifest, index)
      if (op === 'read') {
        assert(item.kind === 'text')
        return item.files[0].bytes.toString('utf8')
      }
      if (op === 'copy') {
        const dir = fs.mkdtempSync(path.join(pkg.base, 'original-'))
        const parts = item.files.map(({ bytes, ...data }, i) => {
          const file = 'part-' + (i + 1) + '.bin'
          fs.writeFileSync(path.join(dir, file), bytes, { flag: 'wx', mode: 0o600 })
          return { ...data, file }
        })
        save(dir, 'index.json', { attempt, manifest, index, parts })
        return dir
      }
      assert(op === 'open' && item.kind === 'interactive')
      const parent = require('electron').BrowserWindow.fromWebContents(sender)
      assert(parent)
      const token = (opening = { cancelled: false })
      try {
        const result = await require('./artifact.cjs').mount(item, reason => {
          token.cancelled = true
          view = undefined
          if (!sender.isDestroyed()) sender.send('voyage-dismissed', reason)
        }, parent)
        if (token.cancelled || sender.isDestroyed() || !port.read()) {
          result.close()
          return false
        }
        view = result
        result.wc.focus()
        return true
      } finally {
        opening = undefined
      }
    })
  }
  return { dismiss, close() { panel?.close(); dismiss(); return port?.close() } }
}
