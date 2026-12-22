'use strict'

// Main process only, and not yet wired or packaged. Joins one holder's native
// thread subscription to the wake coordinator (thread-wake.cjs), so the holder
// reads when the Engine says something may be new, and at no other time.
//
// The Rust side owns the event stream, the credential and verifying the
// subscription with the Engine. It is injected as subscribe(route, callbacks):
// route is { thread, binding, epoch }; callbacks is { hint, disconnected }; it
// returns, or resolves to, a handle { thread, binding, epoch, close() } that it
// has verified for that route. This module trusts nothing else it is given:
// a handle for any other thread, binding or epoch is closed and refused.
//
// Order. A holder subscribes first and catches up second. A hint that arrives
// while the subscription is still being made is dropped: the catch-up read
// begins after it, so it already covers the message the hint names, as long as
// the Engine names a message only once it is committed. A hint from the moment
// catch-up begins goes to the wake coordinator, which reads again for it.
//
// Lifetimes. Every subscribe attempt has its own callbacks. Stop, start for any
// holder (the same thread, binding and epoch included), and disconnect each
// end the current attempt in the same turn: its callbacks do nothing after
// that, and its handle is closed exactly once, including a handle that arrives
// after its attempt ended. A stop or start made from inside native code that
// this module called (a close, a getter, subscribe) is the latest operation and
// holds: a start it interrupted answers superseded and asks for nothing.
//
// A handle's fields are each read once. A read that throws fails the attempt
// as bad_subscription, and the holder may resume.
//
// Disconnect pauses delivery and keeps the cursor the consumer last took.
// Nothing reconnects by itself: resume() asks for a fresh subscription for the
// same thread, binding and epoch, and catch-up begins only once that one is
// verified. A different holder takes over only through start().
//
// It never reads except through the wake coordinator, and never posts, marks
// read, runs anything, times anything, or sees an event or a credential.

const { createThreadWake } = require('./thread-wake.cjs')

const THREAD = /^th_[0-9A-HJKMNP-TV-Z]{26}$/
const BINDING = /^bd_[0-9A-HJKMNP-TV-Z]{26}$/
const count = (n, min, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(n) && n >= min && n <= max

class ThreadSubscriptionError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ThreadSubscriptionError'
    this.code = code
  }
}

// deliver and limit are passed to createThreadWake as they are.
function createThreadSubscription({ subscribe, deliver, limit } = {}) {
  if (typeof subscribe !== 'function') throw new ThreadSubscriptionError('bad_input', 'A subscribe function is needed.')
  const wake = createThreadWake({ deliver, limit })

  let holder = null // { client, route, cursor, state, failure, attempt }
  let ops = 0 // counts start and stop, so an interrupted start can see it was superseded

  const status = () => holder
    ? { ...holder.route, state: holder.state, cursor: holder.state === 'live' ? wake.status().cursor : holder.cursor,
        failure: holder.failure, reading: holder.state === 'live' ? wake.status().failure : null }
    : { thread: null, binding: null, epoch: null, state: 'stopped', cursor: null, failure: null, reading: null }

  // Marks the attempt closed before calling close, so a callback from inside
  // close finds it closed. A failing close changes nothing here.
  function close(a) {
    if (a.closed || !a.handle) return
    a.closed = true
    try {
      const done = Reflect.apply(a.handle.close, a.handle.target, [])
      if (done && typeof done.then === 'function') done.then(undefined, () => {})
    } catch {}
  }

  // Ends delivery for h, keeping the cursor the consumer last took.
  function pause(h) {
    if (h.state === 'live') h.cursor = wake.stop().cursor
  }

  function connect(h) {
    const a = { handle: null, closed: false, ended: false }
    h.attempt = a
    h.state = 'subscribing'
    h.failure = null
    const current = () => holder === h && h.attempt === a && !a.ended

    const hint = x => { if (current() && h.state === 'live') wake.hint(x) }
    const disconnected = () => {
      if (!current()) return
      a.ended = true
      pause(h)
      h.state = 'disconnected'
      close(a)
    }

    let pending
    try {
      pending = Promise.resolve(subscribe(h.route, Object.freeze({ hint, disconnected })))
    } catch {
      pending = Promise.reject(new Error('subscribe threw'))
    }
    return pending.then(handle => settle(h, a, handle, current), () => {
      if (current()) { a.ended = true; h.state = 'failed'; h.failure = { at: 'subscribe', code: 'subscribe_failed' } }
    }).then(status)
  }

  function settle(h, a, handle, current) {
    const fail = code => { if (current()) { a.ended = true; h.state = 'failed'; h.failure = { at: 'subscribe', code } } close(a) }
    // Each field once, close first so a handle can be closed whatever follows.
    // Reading from no handle at all throws, and fails the same way.
    // A getter may call back into this module; current() is checked after.
    const got = {}
    try {
      got.close = handle.close
      if (typeof got.close === 'function') a.handle = { target: handle, close: got.close }
      else return fail('bad_subscription')
      got.thread = handle.thread
      got.binding = handle.binding
      got.epoch = handle.epoch
    } catch {
      return fail('bad_subscription')
    }
    // A late handle, for an attempt already stopped, replaced or disconnected.
    if (!current()) { close(a); return }
    if (got.thread !== h.route.thread || got.binding !== h.route.binding || got.epoch !== h.route.epoch) return fail('wrong_subscription')
    h.state = 'live'
    return wake.start({ client: h.client, thread: h.route.thread, after: h.cursor })
  }

  // Ends the current holder in this turn: its callbacks stop and its handle,
  // now or when it arrives, is closed once.
  function end() {
    const h = holder
    if (!h) return null
    holder = null
    pause(h)
    if (h.attempt) close(h.attempt)
    return h
  }

  return Object.freeze({
    // Replaces any holder, then subscribes for this one and catches up from
    // `after`, the last sequence number the consumer already has. client is
    // this holder's thread client, already attached; main must pass the client
    // made for this same binding and epoch.
    start({ client, thread, binding, epoch, after = 0 } = {}) {
      if (!client || typeof client.read !== 'function') throw new ThreadSubscriptionError('bad_input', 'A thread client is needed.')
      if (typeof thread !== 'string' || !THREAD.test(thread)) throw new ThreadSubscriptionError('bad_input', 'A thread id is needed.')
      if (typeof binding !== 'string' || !BINDING.test(binding)) throw new ThreadSubscriptionError('bad_input', 'A binding id is needed.')
      if (!count(epoch, 1, 0xffffffff)) throw new ThreadSubscriptionError('bad_input', 'An epoch is needed.')
      if (!count(after, 0)) throw new ThreadSubscriptionError('bad_input', 'after must be a message number.')
      const op = ++ops
      end()
      // Closing the old handle may have stopped or started from inside it.
      if (ops !== op) return Promise.resolve({ ...status(), ignored: 'superseded' })
      holder = { client, route: Object.freeze({ thread, binding, epoch }), cursor: after, state: 'subscribing', failure: null, attempt: null }
      return connect(holder)
    },

    // After a disconnect or a failed subscription, asks once for a fresh one
    // for the same holder. Never runs by itself.
    resume() {
      const h = holder
      if (!h) return Promise.resolve({ ...status(), ignored: 'stopped' })
      if (h.state !== 'disconnected' && h.state !== 'failed') return Promise.resolve({ ...status(), ignored: h.state })
      return connect(h)
    },

    // Ends the holder. Returns the cursor the consumer had reached.
    stop() {
      ops++
      const h = end()
      return { thread: h ? h.route.thread : null, cursor: h ? h.cursor : null }
    },

    status,
  })
}

module.exports = { createThreadSubscription, ThreadSubscriptionError }
