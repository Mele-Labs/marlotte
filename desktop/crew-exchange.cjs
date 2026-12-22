'use strict'

// Trusted main explicitly arms one fresh two-role thread. Nothing in a
// renderer request, peer body, or event hint selects a turn or authorizes one.
const { createThreadRoutes } = require('./thread-route.cjs')
const { nativeThreadSession } = require('./native-thread-session.cjs')
const need = value => { if (!value) throw Error('Crew exchange unavailable') }

function exchanges(ship, threads, signalInbox, deadlineMs = 120_000) {
  const registry = createThreadRoutes()
  let active, stopped = false

  async function arm({ voyage, thread, sender, recipient }) {
    need(!stopped && !active && sender !== recipient)
    const controller = new AbortController()
    const routes = []
    const names = [sender, recipient]
    const { promise: done, resolve } = Promise.withResolvers()
    // Waiting for a missing peer, a stalled read or native startup must
    // never occupy the exchange slot forever. Expiry never resends a turn.
    const timer = setTimeout(() => stop('expired'), deadlineMs)
    timer.unref()
    const cancellable = work => Promise.race([work, done.then(() => { throw Error('Stopped') })])
    let armed = false
    function stop(reason = 'stopped') {
      if (controller.signal.aborted) return
      clearTimeout(timer)
      controller.abort()
      for (const route of routes) route.stop()
      active = undefined
      resolve(reason)
    }
    active = { names, stop }
    try {
      const endpoints = await cancellable(Promise.all(names.map((name, i) =>
        threads(name).conversation(voyage, names[1 - i], thread))))
      need(!controller.signal.aborted)
      const ids = endpoints.map(endpoint => JSON.parse(endpoint.identity()))
      for (const [i, id] of ids.entries()) {
        need(id.ship === ship && id.voyage === voyage && id.thread === thread &&
          id.role.name === names[i] && id.peer === ids[1 - i].role.id &&
          id.binding !== ids[1 - i].binding)
      }
      function current() {
        if (!armed || controller.signal.aborted) return false
        try {
          return routes.every((route, i) => {
            const s = route.status()
            const pin = JSON.parse(endpoints[i].identity())
            return s.state === 'live' && !s.failure && !s.reading &&
              pin.binding === ids[i].binding && pin.epoch === ids[i].epoch
          })
        } catch { return false }
      }
      let request, notified = false
      const seen = [0, 0]
      async function consume(i, page) {
        try {
          need(current())
          for (const m of page.messages) {
            const seq = ++seen[i]
            const author = ids[seq - 1]
            need(seq <= 2 && m.seq === seq && !m.corrects &&
              m.fromBinding === author.binding && m.fromEpoch === author.epoch)
            if (seq === 1) {
              need(m.kind === 'request' && !m.replyTo && (!request || request === m.message))
              request = m.message
            } else need(m.kind === 'message' && m.replyTo === request)
            if (m.from === 'me') continue
            need(m.deliveredBinding === ids[i].binding && !m.read && page.messages.at(-1) === m)
            if (seq === 2) need(notified)
            // The verified message supplies its author. Never infer the
            // reviewer from a mutable reminder or the current roster.
            const reviewer = seq === 2 ? { id: author.role.id, binding: author.binding, epoch: author.epoch } : undefined
            need(await signalInbox(ids[i], current, controller.signal, reviewer))
            if (seq === 1) notified = true
            else stop('signalled')
          }
        } catch { stop('refused') }
      }
      for (const [i, endpoint] of endpoints.entries()) {
        const session = nativeThreadSession(endpoint)
        routes.push(registry.open({ route: ids[i], session: {
          call: session.call,
          subscribe: (route, callbacks, signal) => session.subscribe(route, {
            hint: callbacks.hint,
            disconnected(reason) { callbacks.disconnected(reason); stop('disconnected') },
          }, signal),
        }, consumer: page => consume(i, page) }))
      }
      const states = await cancellable(Promise.all(routes.map(route => route.start())))
      need(states.every(s => s.cursor === 0 && s.state === 'live' && !s.failure && !s.reading))
      armed = true
      need(current())
      return Object.freeze({ done, current, stop: () => stop() })
    } catch {
      stop('refused')
      throw Error('Crew exchange unavailable')
    }
  }
  return {
    arm, busy: () => !!active,
    invalidate(role) { if (active?.names.includes(role)) active.stop() },
    close() { stopped = true; active?.stop() },
  }
}
module.exports = { exchanges }
