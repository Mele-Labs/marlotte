'use strict'

// Main process only, and not yet wired or packaged. Composes one bound thread
// route from a thread client (thread-delivery.cjs) and a thread subscription
// (thread-subscription.cjs), so main hands over an identity once and gets back
// a route that can only read that one thread for that one holder.
//
// Main opens a route with:
//   route    { ship, voyage, thread, role: { id, name }, peer, binding, epoch },
//            copied and frozen here; nothing in the returned API selects another.
//   session  the one native session for that identity: { call, subscribe }.
//            call(request) is the transport; subscribe(route, callbacks,
//            signal) is the event subscription, as thread-subscription.cjs
//            describes it, with route { thread, binding, epoch, event },
//            callbacks { hint, disconnected } and an AbortSignal for that one
//            attempt. Both are read once, here, and reach nothing else.
//   consumer a function that takes one page { thread, through, messages } in
//            order and resolves once it has it. Each message carries its id.
//            Delivery is at least once: a page can come again. A reply to a
//            message on an earlier page comes as its own row, and its answers
//            names that message; the earlier row is not sent again.
//   displayed optional: the rows of this thread the consumer already has from
//            an earlier route, each { message, seq, from } as delivered. With
//            start({ after }) it lets a later reply name one of them in
//            answers without reading it again. Never a renderer's.
//
// The Engine is the authority on the identity. Every reply is checked against
// it by the client (its receipt names this binding and epoch), and every
// subscription handle by the subscription. A session made for another identity
// therefore fails closed; it is never trusted because main passed it.
//
// Order on every subscription, the first and each one resume() asks for: the
// native subscription is made and verified, then the thread is attached again
// (threads.list: this thread, in this Voyage, between this role and its peer),
// then catch-up reads from the message cursor. An attach or read that finishes
// after its subscription ended, or after the route ended, reads nothing more
// and delivers nothing.
//
// Two cursors, never mixed. The message cursor is the last thread seq the
// consumer took; it alone decides what is read. The event cursor is the last
// event stream position a verified, live subscription reported with a hint
// ({ thread, seq?, event? }: this thread, seq a positive integer, event a
// `c_` cursor; any other hint is dropped whole); it is only handed back to
// native subscribe on resume, so the stream can continue where it was.
//
// A route ends for good, and closes its subscription, on stop(); when the
// Engine says the binding is gone (a stale_holder reply, or a disconnect with
// reason binding_ended or unknown_binding); when the thread is not this
// route's (wrong_thread); and when a route that replaces it proves itself: one
// opened later for the same role and thread, or the role at a later epoch.
// A route proves its holder only by its own attach, whose receipt names that
// binding and epoch; until then it replaces and blocks nothing, and if it
// fails, only it ends. Opening a role at an earlier epoch than one already
// proved is refused.
//
// Through the session it sends only threads.list and threads.read. It never
// posts, marks read, runs anything, times anything, or sees a credential.

const { createThreadClient, ThreadDeliveryError } = require('./thread-delivery.cjs')
const { createThreadSubscription } = require('./thread-subscription.cjs')

const EVENT = /^c_[0-9a-f]{16}$/
const LOST = new Set(['binding_ended', 'unknown_binding'])
const count = (n, min) => Number.isSafeInteger(n) && n >= min

class ThreadRouteError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ThreadRouteError'
    this.code = code
  }
}

const refuse = (code, message) => { throw new ThreadRouteError(code, message) }

// A copy of the given fields, each read once. A getter that throws is a bad input.
function snapshot(x, keys, what) {
  if (x === null || (typeof x !== 'object' && typeof x !== 'function')) refuse('bad_input', `${what} is needed.`)
  const out = {}
  try {
    for (const k of keys) out[k] = x[k]
  } catch {
    refuse('bad_input', `${what} could not be read.`)
  }
  return out
}

function deepFreeze(x) {
  if (x !== null && typeof x === 'object') {
    for (const v of Object.values(x)) deepFreeze(v)
    Object.freeze(x)
  }
  return x
}

function createThreadRoutes() {
  const roles = new Map() // role id -> { binding, epoch }: the latest holder its own attach proved
  const live = new Set()  // routes not yet ended
  let opened = 0

  function open({ route, session, consumer, limit, displayed } = {}) {
    const given = snapshot(route, ['ship', 'voyage', 'thread', 'role', 'peer', 'binding', 'epoch'], 'A route identity')
    given.role = snapshot(given.role, ['id', 'name'], 'A role')
    const native = { ...snapshot(session, ['call', 'subscribe'], 'A native session'), target: session }
    if (typeof native.call !== 'function' || typeof native.subscribe !== 'function') refuse('bad_input', 'The native session needs call and subscribe.')
    if (typeof consumer !== 'function') refuse('bad_input', 'A consumer is needed.')

    const r = makeRoute(given, native, consumer, limit, displayed)
    const id = r.id

    // Only a holder the Engine has proved can refuse another. An identity main
    // names is a candidate until its own attach proves it, and displaces nothing.
    const held = roles.get(id.role.id)
    if (held && id.epoch < held.epoch) refuse('stale_holder', 'A later holder of this role has a route.')
    if (held && id.epoch === held.epoch && id.binding !== held.binding) refuse('bad_input', 'One epoch names one binding.')
    r.order = ++opened
    live.add(r)
    r.onEnd = () => live.delete(r)
    r.onProof = () => promote(r)
    return r.api
  }

  // A route's attach succeeded, so the Engine's receipt names its binding and
  // epoch: it becomes the role's holder. It ends every route of the role at an
  // earlier epoch or another binding of its epoch, and every route of the same
  // holder opened before it on its thread: the latest open holds. A later
  // epoch, proved or not, is never ended by an earlier one's proof. No earlier
  // holder can be proved after a later one: it is refused at open or ended here.
  function promote(r) {
    const id = r.id
    roles.set(id.role.id, { binding: id.binding, epoch: id.epoch })
    for (const o of [...live]) {
      if (o === r || o.id.role.id !== id.role.id) continue
      const earlier = o.id.epoch < id.epoch || (o.id.epoch === id.epoch && o.id.binding !== id.binding)
      const same = o.id.epoch === id.epoch && o.id.binding === id.binding && o.id.thread === id.thread && o.order < r.order
      if (earlier || same) o.end('replaced')
    }
  }

  return Object.freeze({ open })
}

function makeRoute(given, native, consumer, limit, displayed) {
  const call = request => Reflect.apply(native.call, native.target, [request])
  let client
  try {
    client = createThreadClient({ transport: call, displayed, ...given })
  } catch (e) {
    refuse('bad_input', e instanceof ThreadDeliveryError ? e.message : 'The route identity is malformed.')
  }
  const id = Object.freeze({ ship: given.ship, voyage: given.voyage, thread: given.thread,
    role: Object.freeze({ id: given.role.id, name: given.role.name }), peer: given.peer, binding: given.binding, epoch: given.epoch })

  let ended = null    // why the route ended, once it has
  let started = false
  let attempt = null  // the latest subscribe attempt: { attached }
  let event = null    // the event cursor
  let cursor = null   // the message cursor, once start or stop has set it

  const deliver = page => Reflect.apply(consumer, undefined, [deepFreeze({
    thread: id.thread, through: page.through, messages: structuredClone(page.messages),
  })])

  // Each subscription gets its own attempt and its own callbacks. Native
  // callbacks are read once each and passed on only as fresh plain values.
  const subscribe = (route, callbacks) => {
    const prev = attempt
    const a = { attached: null, reading: false, deferred: null, opening: new AbortController() }
    attempt = a
    // An attempt that is replaced is over, whether or not its open finished.
    if (prev) prev.opening.abort()
    if (ended || attempt !== a) {
      a.opening.abort()
      return Promise.reject(new ThreadRouteError('ended', 'This route has ended.'))
    }
    const live = () => !ended && attempt === a && sub.status().state === 'live'
    // A hint is a plain object with this thread, and optionally a seq and an
    // event cursor, and nothing else. Any other hint is dropped whole.
    // Its getters may call back. A hint from inside them is dropped; a
    // disconnect from inside them is held until they return, and then drops
    // this hint too, so nothing the getters did moves the event cursor.
    const hint = x => {
      if (a.reading || !live()) return
      let h = null
      a.reading = true
      try {
        const plain = x !== null && typeof x === 'object' &&
          [Object.prototype, null].includes(Reflect.getPrototypeOf(x)) &&
          Reflect.ownKeys(x).every(k => k === 'thread' || k === 'seq' || k === 'event')
        if (plain) h = { thread: x.thread, seq: x.seq, event: x.event }
      } catch {
        h = null
      } finally {
        a.reading = false
      }
      if (a.deferred !== null) {
        const reason = a.deferred
        a.deferred = null
        return disconnected(reason)
      }
      // A getter may have stopped or replaced this subscription: then the hint
      // moves nothing, and a resume starts where it would have.
      if (h === null || !live()) return
      if (h.thread !== id.thread) return
      if (h.seq !== undefined && !count(h.seq, 1)) return
      if (h.event !== undefined && !(typeof h.event === 'string' && EVENT.test(h.event))) return
      if (h.event !== undefined && (event === null || h.event > event)) event = h.event
      callbacks.hint(h.seq === undefined ? { thread: h.thread } : { thread: h.thread, seq: h.seq })
    }
    const disconnected = reason => {
      if (a.reading) {
        if (a.deferred === null) a.deferred = typeof reason === 'string' ? reason : ''
        return
      }
      const state = sub.status().state
      if (!ended && attempt === a && (state === 'live' || state === 'subscribing') && LOST.has(reason)) end('stale_holder')
      else callbacks.disconnected()
      a.opening.abort()
    }
    // The signal is this attempt's alone: it aborts, synchronously, when the
    // route ends, when this attempt disconnects or fails to open, or when a
    // later attempt replaces it. Native code may cancel an open still pending.
    let opened
    try {
      opened = Reflect.apply(native.subscribe, native.target, [
        Object.freeze({ thread: route.thread, binding: route.binding, epoch: route.epoch, event }),
        Object.freeze({ hint, disconnected }),
        a.opening.signal,
      ])
    } catch (e) {
      a.opening.abort()
      throw e
    }
    return Promise.resolve(opened).then(undefined, e => {
      a.opening.abort()
      throw e
    })
  }

  // The only client the subscription sees. The first read of each attempt
  // attaches again; nothing reads for an attempt or a route that has ended.
  const reader = Object.freeze({
    async read(input) {
      const a = attempt
      const current = () => !ended && attempt === a && sub.status().state === 'live'
      if (!current()) refuse('ended', 'This subscription has ended.')
      try {
        if (!a.attached) a.attached = client.attach()
        try {
          await a.attached
        } catch (e) {
          if (attempt === a) a.attached = null // a later hint attaches again
          throw e
        }
        if (!current()) refuse('ended', 'This subscription has ended.')
        r.onProof()
        if (!current()) refuse('ended', 'This subscription has ended.')
        return await client.read(input)
      } catch (e) {
        // A late failure of an earlier attempt ends nothing its successor holds.
        if (attempt === a && e instanceof ThreadDeliveryError && (e.code === 'stale_holder' || e.code === 'wrong_thread')) end(e.code)
        throw e
      }
    },
  })

  let sub
  try {
    sub = createThreadSubscription({ subscribe, deliver, limit })
  } catch {
    refuse('bad_input', 'limit must be from 1 to 500.')
  }

  const r = { id, api: null, order: 0, onEnd: null, onProof: null, end }

  // Ends the route in this turn, once. The subscription is stopped, which
  // closes its handle; the cursor the consumer reached is kept.
  function end(reason) {
    if (ended) return
    ended = reason
    if (r.onEnd) r.onEnd()
    const was = sub.stop()
    if (was.cursor !== null) cursor = was.cursor
    // Last, so whatever native code does when it hears the abort finds the
    // route already ended and the subscription stopped.
    if (attempt) attempt.opening.abort()
  }

  function status() {
    const s = sub.status()
    const state = ended ? 'ended' : started ? s.state : 'ready'
    return {
      ...id, state, ended,
      cursor: ended || !started ? cursor : s.cursor,
      event,
      failure: s.failure,
      reading: s.reading,
    }
  }

  r.api = Object.freeze({
    // Subscribes, attaches and catches up from `after`, the last thread seq the
    // consumer already has. Once per route.
    start({ after = 0 } = {}) {
      if (ended) return Promise.resolve({ ...status(), ignored: 'ended' })
      if (started) return Promise.resolve({ ...status(), ignored: 'started' })
      if (!count(after, 0)) refuse('bad_input', 'after must be a message number.')
      started = true
      cursor = after
      return sub.start({ client: reader, thread: id.thread, binding: id.binding, epoch: id.epoch, after }).then(() => status())
    },

    // After a disconnect or a failed subscription, asks once for a fresh one.
    resume() {
      if (ended) return Promise.resolve({ ...status(), ignored: 'ended' })
      if (!started) return Promise.resolve({ ...status(), ignored: 'ready' })
      return sub.resume().then(x => x.ignored ? { ...status(), ignored: x.ignored } : status())
    },

    // Ends the route for good. Returns the message cursor the consumer reached.
    stop() {
      end('stopped')
      return { thread: id.thread, cursor }
    },

    status,
  })
  return r
}

module.exports = { createThreadRoutes, ThreadRouteError }
