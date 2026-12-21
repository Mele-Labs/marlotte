'use strict'

// Main only. One native endpoint, already bound to one thread. Rust owns
// credentials, stream resume positions and the identity checked at open.
// The desktop separately verifies every Engine receipt and page before use.
const unavailable = () => new Error('Thread session unavailable.')
const positive = n => Number.isSafeInteger(n) && n > 0

// Cleanup is best-effort. A failed close cannot make callbacks live again or
// prevent the route from learning that the binding ended.
function cleanup(action) {
  try { Promise.resolve(action()).catch(() => {}) } catch {}
}

function nativeThreadSession(endpoint) {
  let active = null
  let pending = null

  async function call(request) {
    const held = active
    if (!held || request.v !== 1) throw unavailable()
    const { op, input } = request
    let reply
    try {
      if (op === 'threads.list') {
        // Native listing always uses the pinned scope, never a supplied scope.
        reply = await endpoint.listing()
      } else if (op === 'threads.read' && input.thread === held.thread) {
        const { after = 0, limit = 100 } = input
        if (!Number.isSafeInteger(after) || after < 0 || !positive(limit) || limit > 500 ||
            Object.keys(input).some(k => !['thread', 'after', 'limit'].includes(k))) throw unavailable()
        // Keep the full safe integer range across the native boundary.
        reply = await endpoint.readPage(String(after), limit)
      } else throw unavailable()
      if (active !== held) throw unavailable()
      return JSON.parse(reply)
    } catch { throw unavailable() }
  }

  async function subscribe(route, callbacks, signal) {
    if (!signal || signal.aborted || active || pending) throw unavailable()
    let opening, stream
    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      if (pending === close) pending = null
      if (active?.close === close) active = null
      signal.removeEventListener('abort', close)
      cleanup(() => stream ? stream.close() : opening?.cancel())
    }
    function lost(reason) {
      if (closed) return
      close()
      callbacks.disconnected(reason)
    }
    async function listen() {
      while (!closed) {
        const raw = await stream.next()
        if (closed) return
        const { value, event } = JSON.parse(raw)
        if (value === 'invalid') return lost('binding_ended')
        if (typeof event !== 'string' || !/^c_[0-9a-f]{16}$/.test(event)) return lost()
        const hint = { thread: route.thread, event }
        if (value !== 'catch-up') {
          const seq = Number(value)
          if (!positive(seq) || String(seq) !== value) return lost()
          hint.seq = seq
        }
        callbacks.hint(hint)
      }
    }
    try {
      pending = close
      opening = endpoint.begin()
      signal.addEventListener('abort', close, { once: true })
      if (signal.aborted) throw unavailable()
      stream = await opening.open()
      // Native open returns null only for a definitively invalid session.
      // An unconfirmed failure rejects and remains eligible for resume.
      if (stream === null) { lost('binding_ended'); throw unavailable() }
      if (closed) { cleanup(() => stream.close()); throw unavailable() }
      const { thread, binding, epoch } = JSON.parse(stream.identity())
      if (thread !== route.thread || binding !== route.binding || epoch !== route.epoch) throw unavailable()
      const handle = Object.freeze({ thread, binding, epoch, close })
      pending = null
      active = handle
      listen().catch(() => lost())
      return handle
    } catch {
      close()
      throw unavailable()
    }
  }
  return Object.freeze({ call, subscribe })
}

module.exports = { nativeThreadSession }
