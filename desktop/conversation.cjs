// Private app-owned stdio pair. No shell, address, discovery, or retry of mutations.
const fs = require('node:fs')
const { spawn } = require('node:child_process')
const { join } = require('node:path')
const { directory } = require('./profile.cjs')

module.exports = function connect(root, port, broadcast) {
  const { draft, history, first: fresh } = port
  const cwd = join(root, 'conversation')
  const scratch = join(root, 'workers')
  const enrolled = !!history && !draft.snapshot().problem
  directory(cwd)
  directory(scratch)
  let worker, pending, snapshot = null, closing = false, sequence = 0
  function install(value) {
    if (!value || value.identity?.history !== history) throw Error('history')
    const q = value.local?.request
    const state = draft.snapshot()
    // Legacy profiles only. Crash between capture and clearing the editor. Consume only the exact
    // saved revision. A later draft, even with identical text, wins.
    if (q && !state.profile.outgoing && !state.problem && state.profile.revision === q.revision) {
      if (state.profile.conversations.text !== q.text) throw Error('revision')
      state.profile.conversations = { text: '', start: 0, end: 0, direction: 'none' }
      const saved = draft.save(q.revision, state.profile)
      if (saved.problem) throw Error('draft')
      broadcast('saved', saved.profile)
    }
    snapshot = value
    broadcast('turn-changed')
  }
  function start(reconnect = true) {
    if (closing || !enrolled) return
    sequence = 0
    const child = spawn(join(process.resourcesPath, 'workspace_interaction'), [], {
      cwd, env: { TMPDIR: scratch, D22_HISTORY: history, D22_NEW: fresh && reconnect ? '1' : '0' }, stdio: ['pipe','pipe','ignore'],
    })
    worker = child
    let buffer = '', ready = false
    const deadline = setTimeout(() => child.kill(), 8000)
    child.on('error', () => child.kill())
    child.stdin.on('error', () => child.kill())
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk) => {
      buffer += chunk
      try {
        if (buffer.length > 1024 * 1024) throw Error('overflow')
        let end
        while ((end = buffer.indexOf('\n')) >= 0) {
          const [id, value] = JSON.parse(buffer.slice(0, end))
          buffer = buffer.slice(end + 1)
          if (id !== 0 && id !== pending?.id) throw Error('correlation')
          if (value) install(value)
          if (id) {
            clearTimeout(pending.timer)
            pending.resolve(value)
            pending = undefined
          } else if (!ready) {
            clearTimeout(deadline)
            ready = true
          }
        }
      } catch {
        child.kill()
      }
    })
    child.once('close', () => {
      clearTimeout(deadline)
      if (pending) {
        clearTimeout(pending.timer)
        pending.resolve(null)
        pending = undefined
      }
      worker = undefined
      snapshot = null
      if (!closing) {
        broadcast('turn-changed')
        // A single read-only reattachment after supervisor loss. Never replay stdin.
        if (reconnect) start(false)
      }
    })
  }
  function call(kind, arg, revision = 0) {
    if (closing || pending || !worker || !snapshot) return Promise.resolve(null)
    return new Promise((resolve) => {
      const id = ++sequence
      pending = { id, resolve, timer: setTimeout(() => worker?.kill(), 8000) }
      worker.stdin.write(JSON.stringify([id, kind, arg, revision]) + '\n')
    })
  }
  start()
  return {
    history,
    read: () => snapshot,
    async submit(text, revision) {
      const { profile, problem } = draft.snapshot()
      const last = snapshot?.records.at(-1)
      if (problem || profile.place !== 'conversations' || revision !== profile.outgoing?.revision ||
          typeof text !== 'string' || !text.isWellFormed() || !text.trim() ||
          profile.outgoing.source.text !== text || Buffer.byteLength(text) > 4096 ||
          !snapshot?.available || (last && !last.detached && !last.facts.includes('refused')))
        return false
      const v = await call('submit', text, revision)
      return v?.local.request ?? false
    },
    async stop(attempt) {
      if (typeof attempt !== 'string' || attempt !== snapshot?.records.at(-1)?.attempt)
        throw Error('attempt')
      const v = await call('interrupt', attempt)
      if (!v?.local.stop) throw Error('late stop')
      return v.local.stop
    },
    async close() {
      closing = true
      if (!worker) return
      const child = worker
      await new Promise((resolve) => {
        child.once('close', resolve)
        child.stdin.end()
      })
    },
  }
}
