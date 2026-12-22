'use strict'

// Main process only, and not yet wired or packaged. Holds at most one
// read-only conversation open: the messages (thread-conversation.cjs) and the
// one route that reads them (thread-route.cjs). Nothing is read until main
// calls open, and nothing more is read once it calls close.
//
//   const viewer = createThreadViewer({ changed })
//   viewer.open({ route, session })       an owner asked to see this thread
//   viewer.reconnect({ route, session })  the same conversation, asked for again
//   viewer.close()                        the owner left
//   viewer.view()                         { state, reason, snapshot }
//
// route and session are what thread-route.cjs takes: a full identity and the
// native session made for it. Both are main's. Nothing a renderer sends may
// choose or fill any part of them, and a view names bindings, so main projects
// it before a renderer sees it.
//
// open, reconnect and close act at once and return the view. They throw, and
// change nothing, when the identity or session is refused. changed(view) is
// called for each page taken and each new state or reason. It is not called
// for close, and an earlier connection never calls it.
//
//   closed        no conversation; snapshot is null
//   opening       subscribing or catching up; messages may already be arriving
//   live          caught up, unless reason says the last read or page failed
//   disconnected  nothing more arrives until main reconnects; the messages stay
//
// reason is a code or null. After stale_holder the role has another holder, and
// main reconnects with that one's binding and epoch.
//
// reconnect accepts the same ship, Voyage, thread, role and peer only. It ends
// the connection it replaces, live or not, before it subscribes, so one session
// may be used again, and it reads from the last message held. Nothing here
// reconnects by itself or runs a timer. It never posts or marks read, but as
// with any threads.read, the Engine records the first fetch as delivery.

const { createThreadConversation } = require('./thread-conversation.cjs')
const { createThreadRoutes } = require('./thread-route.cjs')

class ThreadViewerError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ThreadViewerError'
    this.code = code
  }
}
const refuse = (code, message) => { throw new ThreadViewerError(code, message) }

function createThreadViewer({ changed } = {}) {
  if (typeof changed !== 'function') refuse('bad_input', 'A changed function is needed.')
  const routes = createThreadRoutes()
  let conversation = null
  let current = null // { route, caughtUp, state, reason }: the one connection

  function view() {
    if (!current) return Object.freeze({ state: 'closed', reason: null, snapshot: null })
    return Object.freeze({ state: current.state, reason: current.reason, snapshot: conversation.snapshot() })
  }

  // An observer that throws must not make the route think a page was refused.
  function notify() {
    try { changed(view()) } catch {}
  }

  function refresh(c) {
    if (current !== c) return
    const s = c.route.status()
    const down = s.ended !== null || s.state === 'disconnected' || s.state === 'failed'
    const state = down ? 'disconnected' : c.caughtUp ? 'live' : 'opening'
    const reason = down ? s.ended ?? s.failure?.code ?? null : s.reading?.code ?? null
    if (state === c.state && reason === c.reason) return
    Object.assign(c, { state, reason })
    notify()
  }

  // Makes a connection for the conversation without starting it.
  function prepare(held, { route, session } = {}) {
    const { call, subscribe } = session ?? {}
    if (typeof call !== 'function' || typeof subscribe !== 'function') refuse('bad_input', 'The native session needs call and subscribe.')
    const given = held.prepare(route)
    const c = { route: null, after: given.after, caughtUp: false, state: 'opening', reason: null }
    c.route = given.open(routes, {
      taken: notify,
      session: {
        // The route acts on a reply in promise callbacks alone, so by the next
        // immediate its status says how the read ended.
        async call(request) {
          try { return await Reflect.apply(call, session, [request]) } finally { setImmediate(refresh, c) }
        },
        subscribe(target, callbacks, signal) {
          // The route aborts this once it has ended or lost the subscription.
          signal.addEventListener('abort', () => refresh(c), { once: true })
          return Reflect.apply(subscribe, session, [target, callbacks, signal])
        },
      },
    })
    return c
  }

  // Current before the old route stops, so nothing that stop runs is heard as
  // the old one. A close from inside it ends c, and an ended route never starts.
  function connect(c) {
    const old = current
    current = c
    if (old) old.route.stop()
    c.route.start({ after: c.after }).then(() => { c.caughtUp = true; refresh(c) })
    return view()
  }

  return Object.freeze({
    open(given) {
      if (current) refuse('already_open', 'A conversation is already open.')
      const held = createThreadConversation(given?.route)
      const c = prepare(held, given)
      conversation = held
      return connect(c)
    },
    reconnect(given) {
      if (!current) refuse('closed', 'No conversation is open.')
      return connect(prepare(conversation, given))
    },
    close() {
      const old = current
      current = conversation = null
      if (old) old.route.stop()
      return view()
    },
    view,
  })
}

module.exports = { createThreadViewer, ThreadViewerError }
