'use strict'

// Main process only, and not yet wired or packaged. Wakes one bound route's
// thread client when the Engine says something may be new, and hands what it
// reads to an injected consumer.
//
// The Rust side owns the event stream, the credential, route verification and
// reconnecting. This module receives only hints for the one route it was
// started with: { thread } or { thread, seq }, never a raw event. A hint is a
// reason to read, not evidence: the cursor moves only to the last sequence
// number of a page that client.read returned, and only once the consumer has
// taken that page. So a hint that is lost, repeated, late or wrong can delay a
// message, but never skip or invent one.
//
// It reads with client.read({ after, limit }) alone. Reading records delivery,
// as the Engine does on first fetch; nothing here marks anything read, posts,
// or runs anything. There are no timers: it reads at start and on a hint, and
// otherwise waits. Delivery to the consumer is at least once; a page can come
// again after a failure, a stop or a replacement, and each message carries its
// own id.

const { ThreadDeliveryError } = require('./thread-delivery.cjs')

const THREAD = /^th_[0-9A-HJKMNP-TV-Z]{26}$/
const CODE = /^[a-z][a-z0-9_]{0,63}$/
const LIMIT_MAX = 500
const count = (n, min) => Number.isSafeInteger(n) && n >= min
const plain = x => x !== null && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype

class ThreadWakeError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ThreadWakeError'
    this.code = code
  }
}

// deliver({ thread, messages, through }) takes one page, in order, and resolves
// once it has it. limit is the page size; the Engine's default when omitted.
function createThreadWake({ deliver, limit } = {}) {
  if (typeof deliver !== 'function') throw new ThreadWakeError('bad_input', 'A consumer is needed.')
  if (limit !== undefined && !(count(limit, 1) && limit <= LIMIT_MAX)) throw new ThreadWakeError('bad_input', `limit must be from 1 to ${LIMIT_MAX}.`)

  let route = null // the bound route; a result for any other is dropped

  const status = r => r && r === route
    ? { thread: r.thread, cursor: r.cursor, running: r.running, failure: r.failure }
    : { thread: r ? r.thread : null, cursor: r ? r.cursor : null, running: false, failure: null, stopped: true }

  // A page is taken only if it continues from the cursor in order, and says
  // whether there is more in a way that cannot loop without progress.
  function through(page, cursor) {
    if (!plain(page) || !Array.isArray(page.messages)) return null
    let last = cursor
    for (const m of page.messages) {
      if (!plain(m) || !count(m.seq, 1) || m.seq <= last) return null
      last = m.seq
    }
    const more = page.nextAfter
    return more === null || (page.messages.length && more === last) ? { last, more: more !== null } : null
  }

  // One pass reads from the cursor until the Engine says there is no more. A
  // hint that arrived meanwhile without a number, or with one beyond where the
  // pass reached, earns one more pass. A failure keeps the cursor and waits for
  // the next hint or start.
  async function drain(r) {
    try {
      do {
        r.again = false
        r.wanted = 0
        for (let more = true; more;) {
          // A route stopped or replaced, even before this pass began, reads nothing more.
          if (r !== route) return
          let page
          try {
            page = await r.client.read({ after: r.cursor, ...(limit !== undefined && { limit }) })
          } catch (e) {
            if (r === route) r.failure = { at: 'read', code: e instanceof ThreadDeliveryError && CODE.test(e.code) ? e.code : 'read_failed' }
            return
          }
          if (r !== route) return
          const taken = through(page, r.cursor)
          if (!taken) { r.failure = { at: 'read', code: 'bad_page' }; return }
          if (page.messages.length) {
            try {
              await deliver({ thread: r.thread, messages: page.messages, through: taken.last })
            } catch {
              if (r === route) r.failure = { at: 'deliver', code: 'consumer_failed' }
              return
            }
            if (r !== route) return
            r.cursor = taken.last
          }
          r.failure = null
          more = taken.more
        }
      } while (r.again || r.wanted > r.cursor)
    } finally {
      // In the same turn as the last check, so a hint after it starts a new pass.
      r.running = false
    }
  }

  function run(r) {
    if (!r.running) {
      r.running = true
      // The pass begins a turn later, so a hint from inside its first read finds it.
      r.pass = Promise.resolve(r).then(drain)
    }
    return r.pass.then(() => status(r))
  }

  return Object.freeze({
    // Binds the route and catches up from `after`, the last sequence number the
    // consumer already has (0 for none). Starting again replaces the route.
    start({ client, thread, after = 0 } = {}) {
      if (!client || typeof client.read !== 'function') throw new ThreadWakeError('bad_input', 'A thread client is needed.')
      if (typeof thread !== 'string' || !THREAD.test(thread)) throw new ThreadWakeError('bad_input', 'A thread id is needed.')
      if (!count(after, 0)) throw new ThreadWakeError('bad_input', 'after must be a message number.')
      route = { client, thread, cursor: after, failure: null, running: false, pass: null, again: false, wanted: 0 }
      return run(route)
    },

    // A hint names the route's thread, and may name a sequence number the Engine
    // reported. One already covered by the cursor reads nothing. A hint while a
    // pass runs is folded into it and answered at once with folded: true, so a
    // consumer may await a hint without waiting on the pass that is delivering
    // to it; the pass still reads for it before it ends. Otherwise the answer
    // comes when the pass it starts ends. Hints never reject.
    hint(h) {
      const r = route
      if (!r) return Promise.resolve({ ...status(null), ignored: 'stopped' })
      if (!plain(h) || Object.keys(h).some(k => k !== 'thread' && k !== 'seq') || (h.seq !== undefined && !count(h.seq, 1)))
        return Promise.resolve({ ...status(r), ignored: 'bad_hint' })
      if (h.thread !== r.thread) return Promise.resolve({ ...status(r), ignored: 'wrong_thread' })
      if (r.running) {
        if (h.seq === undefined) r.again = true
        else r.wanted = Math.max(r.wanted, h.seq)
        return Promise.resolve({ ...status(r), folded: true })
      }
      if (h.seq !== undefined && h.seq <= r.cursor) return Promise.resolve({ ...status(r), ignored: 'covered' })
      return run(r)
    },

    // Ends the route. A read or consumer call still in flight finishes, but its
    // result moves nothing. Returns the cursor the consumer had reached.
    stop() {
      const r = route
      route = null
      return { thread: r ? r.thread : null, cursor: r ? r.cursor : null }
    },

    status: () => status(route),
  })
}

module.exports = { createThreadWake, ThreadWakeError }
