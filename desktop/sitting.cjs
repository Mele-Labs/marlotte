'use strict'
// The Sitting's one write path: the owner answers a requested decision or
// accepts a handback, recorded in the Voyage journal through the pinned CLI.
//
// The renderer names only what it answers and the owner's words. This host
// builds the whole input from the record it read, and refuses anything that is
// not one of the two shapes below, whatever asks for it. The caller is
// person:owner, asserted: the Engine takes this app's word for who it is (K6).
//
// Commit before acknowledging. Each action gets its idempotency key and is
// written to disk before the CLI runs. An outcome this host did not see is
// reconciled by that key before anything is sent again; an action made while
// the Engine is away is held and says so.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')

const CALLER = 'person:owner'
const SOURCE = 'owner in the desktop'
const LIMIT = 4096
const digest = data => createHash('sha256').update(data).digest('hex')
const need = condition => { if (!condition) throw Error('Refused') }
const text = (s, max = LIMIT) => typeof s === 'string' && s.trim().length > 0 && Buffer.byteLength(s) <= max
const id = s => typeof s === 'string' && /^[\x21-\x7e]{1,128}$/.test(s)
const exactly = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).sort().join() === [...keys].sort().join()

// The only two records this app may write, field for field.
function permitted(input) {
  need(exactly(input, input?.kind === 'decision' ? ['voyage', 'kind', 'level', 'supersedes', 'body'] : ['voyage', 'kind', 'level', 'body']))
  need(/^[a-z0-9-]{1,64}$/.test(input.voyage) && input.level === 'recorded')
  const b = input.body
  if (input.kind === 'decision') {
    need(id(input.supersedes) && exactly(b, ['question', 'status', 'resolution', 'source']) &&
      text(b.question) && b.status === 'resolved' && text(b.resolution) && b.source === SOURCE)
  } else {
    need(input.kind === 'acceptance' && exactly(b, ['assignment', 'accepted_by', 'judgment']) &&
      id(b.assignment) && b.accepted_by === 'owner' && text(b.judgment))
  }
  need(Buffer.byteLength(JSON.stringify(input)) <= LIMIT)
  return input
}

class Offline extends Error {}
class Unknown extends Error {}
class Refusal extends Error { constructor(code, message) { super(message); this.code = code } }

// One CLI call as the owner. Exit 2 is the CLI's "no Engine answered": it never
// connected, so nothing was sent. A reply the host can't read, a timeout or a
// crash leaves the outcome unknown.
function call(binding, op, input, key) {
  need(op === 'voyage.record' ? !!key : op === 'voyage.entries')
  need(digest(fs.readFileSync(binding.cli)) === binding.cliHash)
  const args = ['--json', '--caller', CALLER, 'call', op, ...(key ? ['--idempotency-key', key] : []), '--input', JSON.stringify(input)]
  return new Promise((resolve, reject) => {
    execFile(binding.cli, args, {
      env: { MARLOTTE_FLEET_HOME: binding.home, PATH: '/usr/bin:/bin' },
      timeout: binding.timeout ?? 10_000, maxBuffer: 1024 * 1024,
    }, (error, stdout) => {
      if (error && error.code === 2) return reject(new Offline())
      let reply
      try { reply = JSON.parse(stdout) } catch { return reject(new Unknown()) }
      const mine = reply?.receipt?.op === op && reply.receipt.caller?.kind === 'person' && reply.receipt.caller.id === 'owner'
      if (!error && reply?.ok === true && mine && reply.result && typeof reply.result === 'object') return resolve(reply.result)
      // The Engine answered and said no; nothing was recorded.
      if (error?.code === 1 && reply?.ok === false && mine && typeof reply.error?.code === 'string')
        return reject(new Refusal(reply.error.reason ?? reply.error.code, String(reply.error.message ?? '')))
      reject(new Unknown())
    })
  })
}

// What the owner may say. Everything else about the record comes from the host.
function request(r) {
  need(exactly(r, r?.action === 'answer' ? ['action', 'target', 'answer'] : ['action', 'target', 'judgment']))
  need(id(r.target))
  if (r.action === 'answer') need(text(r.answer))
  else need(r.action === 'accept' && text(r.judgment))
  return r
}

function open(binding, { read, changed }) {
  const file = join(binding.state, 'pending.json')
  const save = actions => {
    const tmp = file + '.tmp'
    const fd = fs.openSync(tmp, 'w', 0o600)
    fs.writeSync(fd, JSON.stringify({ version: 1, actions }))
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fs.renameSync(tmp, file)
    const dir = fs.openSync(binding.state, 'r')
    fs.fsyncSync(dir)
    fs.closeSync(dir)
  }
  // An action that was being sent when the app stopped has an unknown outcome.
  // One already recorded, refused or stale was shown; it is not kept.
  let actions = []
  try {
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'))
    need(stored.version === 1 && Array.isArray(stored.actions))
    actions = stored.actions.filter(a => ['sending', 'unknown', 'held'].includes(a.state))
      .map(a => ({ ...a, input: permitted(a.input), state: a.state === 'sending' ? 'unknown' : a.state }))
  } catch (e) { if (e.code !== 'ENOENT') throw e }
  save(actions)
  let busy = Promise.resolve()

  const update = (action, change) => {
    Object.assign(action, change, { at: new Date().toISOString() })
    save(actions)
    changed(action.state)
  }

  // Whether the target still waits on an answer, from a fresh read of the brief.
  async function current(action) {
    const brief = await read(action.input.voyage)
    return action.input.kind === 'decision'
      ? brief.decisions.some(d => d.entry === action.target)
      : brief.handbacks.some(h => h.assignment === action.target) && brief.assignments.some(a => a.entry === action.target)
  }

  async function reconcile(action) {
    const { entries } = await call(binding, 'voyage.entries', { voyage: action.input.voyage, key: action.key })
    need(Array.isArray(entries) && entries.length <= 1)
    const found = entries[0]
    if (found) need(found.key === action.key && found.caller === CALLER && found.kind === action.input.kind)
    return found
  }

  // Sends one action, after a fresh check that it is still wanted. A held or
  // unknown action is first looked up by its key, so nothing is recorded twice.
  async function deliver(action) {
    const before = action.state
    let sent = false
    try {
      if (action.tried) {
        const found = await reconcile(action)
        if (found) return update(action, { state: 'recorded', entry: found.id, seq: found.seq })
      }
      if (!(await current(action))) return update(action, { state: 'stale' })
      sent = true
      update(action, { state: 'sending', tried: true })
      const result = await call(binding, 'voyage.record', action.input, action.key)
      need(id(result.id) && Number.isSafeInteger(result.seq))
      update(action, { state: 'recorded', entry: result.id, seq: result.seq })
    } catch (e) {
      // Not sent this time: it keeps the state it had, and a new one is held.
      if (!sent) return update(action, { state: before === 'sending' ? 'held' : before })
      if (e instanceof Offline) update(action, { state: 'held' })
      else if (e instanceof Refusal) update(action, { state: 'refused', reason: e.code })
      else update(action, { state: 'unknown' })
    }
  }

  const serial = fn => (busy = busy.then(fn, fn))

  return {
    // The owner's request. One action per target at a time: a second press while
    // one is sending, held or unknown sends nothing and returns the first.
    act(raw, view) {
      const r = request(raw)
      const first = actions.find(a => a.target === r.target && !['refused', 'stale'].includes(a.state))
      if (first) return first.key
      need(view?.state === 'ready')
      let input
      if (r.action === 'answer') {
        const d = view.decisions.find(x => x.entry === r.target)
        need(d)
        input = { voyage: view.voyage.slug, kind: 'decision', level: 'recorded', supersedes: d.entry,
          body: { question: d.question, status: 'resolved', resolution: r.answer.trim(), source: SOURCE } }
      } else {
        const a = view.steps.map(s => s.assignment).find(x => x?.entry === r.target)
        need(a?.handback && !a.accepted)
        input = { voyage: view.voyage.slug, kind: 'acceptance', level: 'recorded',
          body: { assignment: a.entry, accepted_by: 'owner', judgment: r.judgment.trim() } }
      }
      permitted(input)
      // Written down, with its key, before anything is sent.
      actions = actions.filter(a => a.target !== r.target)
      const action = { key: 'desktop-' + randomUUID(), target: r.target, input, state: 'sending', at: new Date().toISOString() }
      actions.push(action)
      save(actions)
      changed()
      void serial(() => deliver(action))
      return action.key
    },
    // Held and unknown actions go again once the Engine answers, each looked up first.
    resume() {
      return serial(async () => {
        for (const a of actions.filter(x => ['held', 'unknown'].includes(x.state))) await deliver(a)
      })
    },
    idle: () => busy,
    // What the renderer shows, for one Voyage.
    view(voyage) {
      return Object.fromEntries(actions.filter(a => a.input.voyage === voyage).map(a => [a.target, {
        state: a.state, kind: a.input.kind,
        said: a.input.kind === 'decision' ? a.input.body.resolution : a.input.body.judgment,
        question: a.input.body.question, ...(a.reason ? { reason: a.reason } : {}),
      }]))
    },
  }
}

module.exports = { open, permitted, request, SOURCE }
