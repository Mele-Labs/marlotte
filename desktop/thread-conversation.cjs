'use strict'

// Main process only, and not yet wired or packaged. Keeps the messages of one
// thread, as one role sees it, across the routes (thread-route.cjs) that read
// them. It holds no session, client or transport, so it cannot call the Engine:
// it cannot post, mark read or fetch. Its rows name bindings, so neither they
// nor anything else here is for a renderer.
//
// A conversation is made for one ship, Voyage, thread, role and peer.
// prepare(route) takes the full identity main is about to open and refuses any
// other thread, role, peer or scope. The binding and epoch may differ, because
// a later holder of the role reads the same thread. It captures, in the same
// turn, what that route needs:
//   const given = conversation.prepare(route)
//   given.open(routes, { session }).start({ after: given.after })
// where after is the last seq held and displayed names the held rows. Both come
// only from pages a route delivered here. open also takes limit, and taken, a
// function called after each page is merged. All routes of one conversation
// come from one createThreadRoutes().
//
// Preparing displaces nothing. Routes open in the order they were prepared:
// once a later preparation has opened, opening an earlier one is refused as
// replaced, before the routes hear of it, so it cannot end the later route.
// That keeps this order the same as the one in which routes replace each other.
// Once a later route delivers a page, pages from earlier ones are refused.
//
// A page is merged whole or refused whole, and a refusal is a throw, which
// leaves the route's cursor where it was. A page that comes again adds nothing.
// A row that differs from the one held is refused, and so is a message that was
// not held at or below the cursor, where every place is already known.
// delivered and read change only when the Engine sends that same message again
// with the receipt set, and never go back.
//
// replies lists the other party's messages naming a row in reply_to. A late
// reply is added there and changes nothing else on the earlier row, so a
// replied row can still be unread. Empty means none so far.

const { isDeepStrictEqual } = require('node:util')

const SAME = ['message', 'seq', 'from', 'kind', 'body', 'refs', 'replyTo', 'corrects', 'postedAt', 'fromBinding', 'fromEpoch']

class ThreadConversationError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ThreadConversationError'
    this.code = code
  }
}
const refuse = (code, message) => { throw new ThreadConversationError(code, message) }

// A frozen copy of who and what a conversation is for, each field read once.
function scopeOf(x) {
  const { ship, voyage, thread, role, peer } = x ?? {}
  const { id, name } = role ?? {}
  if (![ship, voyage, thread, id, name, peer].every(s => typeof s === 'string' && s !== ''))
    refuse('bad_input', 'A conversation needs a ship, Voyage, thread, role and peer.')
  return Object.freeze({ ship, voyage, thread, role: Object.freeze({ id, name }), peer })
}

function createThreadConversation(identity) {
  const pinned = scopeOf(identity)
  let rows = new Map() // message id -> frozen row, in seq order
  let cursor = 0
  let prepared = 0
  let opened = 0       // the latest preparation that opened a route
  let latest = 0       // the latest preparation whose route delivered a page

  function prepare(route) {
    const scope = scopeOf(route)
    if (!isDeepStrictEqual(scope, pinned)) refuse('wrong_conversation', 'This conversation belongs to another thread or role.')
    const { binding, epoch } = route
    const order = ++prepared
    const given = {
      route: Object.freeze({ ...scope, binding, epoch }),
      displayed: Object.freeze([...rows.values()].map(({ message, seq, from }) => Object.freeze({ message, seq, from }))),
    }
    return Object.freeze({
      ...given,
      after: cursor,
      open(routes, { session, limit, taken } = {}) {
        if (order < opened) refuse('replaced', 'A later route has opened for this conversation.')
        const route = routes.open({ ...given, session, limit, consumer(page) {
          if (order < latest) refuse('replaced', 'A later route has delivered to this conversation.')
          take(page)
          latest = order
          if (taken) taken()
        } })
        opened = order
        return route
      },
    })
  }

  // Works on copies and keeps them only once the whole page holds together.
  function take({ thread, through, messages }) {
    if (thread !== pinned.thread) refuse('wrong_conversation', 'The page is for another thread.')
    const next = new Map(rows)
    let last = 0
    for (const m of messages) {
      if (m.seq <= last) refuse('contradiction', 'The page is out of order.')
      last = m.seq
      const held = next.get(m.message)
      if (held ? !SAME.every(k => isDeepStrictEqual(m[k], held[k])) : m.seq <= cursor)
        refuse('contradiction', 'The page contradicts a message already held.')
      if (held && held.deliveredBinding !== null && m.deliveredBinding !== null && held.deliveredBinding !== m.deliveredBinding)
        refuse('contradiction', 'The page contradicts a delivery already held.')
      next.set(m.message, Object.freeze({
        ...Object.fromEntries(SAME.map(k => [k, m[k]])),
        deliveredBinding: m.deliveredBinding ?? held?.deliveredBinding ?? null,
        delivered: m.delivered || !!held?.delivered, read: m.read || !!held?.read,
        replies: held?.replies ?? Object.freeze([]),
      }))
      const target = next.get(m.replyTo)
      // The route says whose message a peer's reply names. It must agree with the row held.
      if (m.answers !== (m.from === 'peer' && target?.from === 'me' ? m.replyTo : null))
        refuse('contradiction', 'The reply does not match the message it names.')
      if (target && target.from !== m.from && !target.replies.includes(m.message))
        next.set(target.message, Object.freeze({ ...target, replies: Object.freeze([...target.replies, m.message]) }))
    }
    if (through !== last) refuse('contradiction', 'The page does not end where it says.')
    rows = next
    cursor = Math.max(cursor, last)
  }

  return Object.freeze({
    prepare,
    // What is held now, frozen. A later page does not change it.
    snapshot: () => Object.freeze({ ...pinned, cursor, messages: Object.freeze([...rows.values()]) }),
  })
}

module.exports = { createThreadConversation, ThreadConversationError }
