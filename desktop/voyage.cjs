// Main-process adapter for the explicitly staged disposable offline app only.
// Engine reads drive presentation. Renderer input cannot select commands,
// programs, worker payloads, paths, receipts or verification outcomes.
'use strict'
const fs = require('node:fs')
const { join, isAbsolute } = require('node:path')
const assert = require('node:assert/strict')
const { connect } = require('./voyage-engine.cjs')
const { directory, pages, vault, execute, verify, save } = require('./voyage-evidence.cjs')

const goal = 'Compare how two pages with the same title can be told apart'
const steps = [
  { id: 'source', worker: 'cli', task: 'Identify the two pages and their sources', needs: [] },
  { id: 'compare', worker: 'cli', task: 'Compare the labels with and without their sources', needs: ['source'] }
]
const keys = (object, names) => object && Object.keys(object).sort().join(' ') === names
const unavailable = 'The offline session needs reconciliation. No work will be repeated.'
const stale = 'The plan has changed. Review the current plan before continuing.'

// The rehearsal cannot adopt a plan or worker supplied by a different client.
function checkPlan(state) {
  const v = state.view
  if (state.head) assert.equal(v.goal, goal)
  if (!v.plan) return
  assert.equal(v.plan, 1)
  assert.deepEqual(v.steps.map(({id,worker,task,needs}) => ({id,worker,task,needs})), steps)
  assert(!v.steps[0].delegate && (!v.steps[1].delegate || v.steps[1].delegate === 'mcp'))
}

exports.goal = goal
exports.openVoyage = async function openVoyage({ root, engine, node, resume = false, onChange = () => {} }) {
  let restoredHead
  let api, state, error = null, busy = false, held = false, closing = false
  let queue = Promise.resolve(), shutdown
  function serialize(fn) {
    const next = queue.then(fn)
    queue = next.catch(() => {})
    return next
  }
  function snapshot() {
    const artifacts = []
    if (!held) for (const a of state.view.attempts) {
      const b = a.bundle
      if (b?.status !== 'intact') continue
      try {
        const items = store.load(state.session, a)
        items.forEach(({ title, kind, files }, index) => artifacts.push({
          attempt: a.id, step: a.step, worker: a.worker, generation: a.generation,
          ...b, index, title, kind, files: files.map(({ bytes, ...file }) => file)
        }))
      } catch {
        error = 'An evidence file is missing or has changed. The original review is preserved.'
      }
    }
    const continueStep = !busy && !held && !closing && !error ? unused()?.id ?? null : null
    return structuredClone({ ...state, artifacts, busy, error, continueStep })
  }
  function notify() {
    if (state && !closing) {
      try { onChange(snapshot()) } catch { /* presentation loss cannot repeat an effect */ }
    }
  }
  function disconnect() {
    held = true
    error = unavailable
    notify()
  }
  let store
  try {
    assert(isAbsolute(root) && isAbsolute(node) && typeof resume === 'boolean')
    assert(fs.statSync(node).isFile() && /^node$/.test(require('node:path').basename(node)))
    if (!resume) {
      fs.mkdirSync(root, { mode: 0o700 })
      for (const part of ['objects', 'worker']) fs.mkdirSync(join(root, part), { mode: 0o700 })
    }
    directory(root)
    directory(join(root, 'objects'))
    directory(join(root, 'worker'))
    store = vault(root)
    api = await connect({ root, engine, resume, disconnect })
    state = await api.snapshot()
    checkPlan(state)
    if (resume) restoredHead = state.head
  } catch {
    await api?.close().catch(() => {})
    throw Error('Cannot open the verified offline Voyage session.')
  }
  function live() {
    if (held || closing) throw Error(unavailable)
  }
  async function change(role, op, fields) {
    if (held) throw Error(unavailable)
    const next = await api.change(role, op, fields, state.head)
    checkPlan(next)
    state = next
    notify()
    return state.view
  }
  const owner = (op, data) => change('owner', op, data)
  async function observe(attempt) {
    const result = await api.evidence(attempt)
    assert.equal(result.head, state.head)
    assert.deepEqual(result.attempt, state.view.attempts.find(a => a.id === attempt))
    return result.attempt
  }
  function sourcePassed() {
    const source = state.view.steps[0]
    const attempt = state.view.attempts.find(a => a.id === source?.attempt)
    return source?.phase === 'passed' && attempt?.step === 'source' &&
      attempt.verification?.outcome === 'passed' && attempt.bundle?.status === 'intact' &&
      attempt.verification.manifest === attempt.bundle.manifest
  }
  async function sourceRows() {
    assert(sourcePassed())
    const input = await observe(state.view.steps[0].attempt)
    const items = store.load(api.session, input)
    verify('source', items)
    return JSON.parse(items[0].files[0].bytes)
  }
  function eligible(id) {
    const v = state.view
    const step = v.steps.find(s => s.id === id)
    if (!step?.granted || step.attempt || step.phase !== 'eligible' || !v.approved) return
    if (id === 'source' && !step.delegate && v.eligible.includes(id)) return step
    if (id === 'compare' && sourcePassed() && step.delegate === 'mcp' && v.delegated.includes(id)) return step
  }
  function unused() {
    if (state.head === restoredHead) return eligible('source') || eligible('compare')
  }
  async function run(step) {
    const role = step.delegate || step.worker
    const generation = step.delegate ? { generation: step.generation } : {}
    const claim = await change(role, 'claim', { plan: 1, step: step.id, ...generation })
    const attempt = claim.steps.find(s => s.id === step.id).attempt
    const ref = { attempt, ...generation }
    live()
    const start = await change(role, 'start', ref)
    const a = start.attempts.find(item => item.id === attempt)
    assert(a.worker === role && a.step === step.id && a.phase === 'started' && a.generation === step.generation)
    const rows = step.id === 'compare' ? await sourceRows() : pages
    // A committed start permit is not proof of continued writer custody.
    // Fail closed on a disconnect at the release boundary.
    assert.deepEqual(await api.snapshot(), state)
    live()
    directory(join(root, 'worker'))
    save(join(root, 'release-' + attempt), { ...ref, role, step: step.id, session: api.session, head: state.head })
    const packet = await execute(node, join(root, 'worker'), step.id, rows)
    save(join(root, 'exit-' + attempt), { ...ref, code: 0 })
    const collection = store.ingest(api.session, a, packet)
    await change(role, 'attach', { ...ref, ...collection })
    const attached = await observe(attempt)
    assert.equal(attached.bundle.status, 'unchecked')
    assert.equal(attached.bundle.manifest, collection.manifest)
    store.load(api.session, attached)
    const basis = { ...ref, manifest: collection.manifest }
    await owner('inspect', { ...basis, status: 'intact' })
    await change(role, 'report', { ...ref, outcome: 'done', evidence: 'Original files supplied for review.' })
    if (step.delegate) await change(role, 'return', ref)
    const submitted = await observe(attempt)
    assert.equal(submitted.phase, step.delegate ? 'returned' : 'reported')
    let outcome = 'passed', evidence
    try {
      evidence = verify(step.id, store.load(api.session, submitted))
    } catch {
      outcome = 'failed'
      evidence = 'The supplied files did not match the independent comparison.'
    }
    await owner('verify', { ...basis, outcome, evidence })
  }
  function validate(c) {
    if (!c || busy || c.head !== state.head) throw Error(stale)
    const v = state.view
    if (c.op === 'start' && !state.head && (keys(c, 'head op') ||
        (keys(c, 'goal head op') && c.goal === goal))) return
    if (c.op === 'approve' && keys(c, 'head op') && v.plan === 1 && !v.approved) return
    if (c.op === 'grant' && keys(c, 'head op') && v.approved &&
        !v.steps[0].granted && !v.steps[0].attempt) return
    if (c.op === 'continue' && keys(c, 'head op') && !error && unused()) return
    if (c.op === 'delegate' && sourcePassed() && !error && keys(c, 'head op step worker') && c.step === 'compare' && c.worker === 'mcp' &&
        v.approved && !v.steps[1].delegate && !v.steps[1].attempt) return
    throw Error('That action is unavailable for this offline plan.')
  }
  async function command(input) {
    live()
    const c = structuredClone(input)
    validate(c)
    busy = true
    notify()
    return serialize(async () => {
      try {
        live()
        if (c.op === 'start') {
          await owner('create', { goal })
          await change('mcp', 'propose', { steps })
        } else if (c.op === 'approve') await owner('approve', { plan: 1 })
        else {
          // A grant and its claim are separate commits. A clean quit can
          // leave the former intact. Only an explicit continuation claims it.
          const id = c.op === 'continue' ? unused().id : c.op === 'grant' ? 'source' : 'compare'
          if (id === 'compare') {
            await sourceRows()
            live()
          }
          if (c.op === 'grant') await owner('grant', { plan: 1, step: id })
          if (c.op === 'delegate') await owner('delegate', { plan: 1, step: id, worker: 'mcp' })
          if (!closing) {
            live()
            const step = eligible(id)
            assert(step)
            await run(step)
          }
        }
      } catch (e) {
        if (e.confirmed) error = stale
        else disconnect()
        throw Error(error)
      } finally {
        busy = false
        notify()
      }
      return snapshot()
    })
  }
  async function artifact(input) {
    const c = structuredClone(input)
    if (!keys(c, 'attempt index manifest') || !Number.isSafeInteger(c.index) || c.index < 0 ||
        typeof c.attempt !== 'string' || typeof c.manifest !== 'string') throw Error('Invalid evidence reference.')
    return serialize(async () => {
      live()
      const match = state.view.attempts.find(a => a.id === c.attempt)
      if (!match?.bundle || match.bundle.manifest !== c.manifest || c.index >= match.bundle.artifacts) {
        throw Error('The requested evidence does not belong to this result.')
      }
      let a
      try { a = await observe(c.attempt) } catch { disconnect(); throw Error(unavailable) }
      live()
      if (a.bundle.status !== 'intact') throw Error('The evidence is unavailable.')
      try { return store.load(api.session, a)[c.index] } catch {
        error = 'The original evidence is unavailable or has changed.'
        notify()
        throw Error(error)
      }
    })
  }
  return {
    command, artifact,
    async read() {
      // Progress callbacks may read the committed prefix while a command is
      // running. Otherwise confirm the current writer without waking work.
      if (busy || held || closing) return snapshot()
      return serialize(async () => {
        if (!closing && !held) {
          try { assert.deepEqual(await api.snapshot(), state) } catch { disconnect() }
        }
        return snapshot()
      })
    },
    idle: () => serialize(snapshot),
    close() {
      if (!shutdown) {
        closing = true
        shutdown = serialize(() => api.close().catch(() => ({ held: true, session: state.session })))
      }
      return shutdown
    }
  }
}
