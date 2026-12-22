'use strict'

// Main process only, and not yet wired or packaged. Opens one new thread
// between this role and one peer, explicitly, through the native
// SessionThreads.openThread(voyage, peerName, subject, key), which resolves to
// the Engine's whole reply as JSON. Nothing here runs during discovery, reads
// or posts: an opening happens only when main calls open() or retry().
//
// Main gives each session its trusted pair, which nothing here selects:
//   pair  { ship, voyage, role: { name, id }, peer: { name, id }, binding, epoch }
// and a durable store, the one each session's intents are kept in:
//   record(intent)  keeps the exact intent and resolves to true once it is
//                   durable; anything else (false: the key is already kept)
//                   and nothing is sent.
//   pending()       every intent kept and not yet settled. Only those of
//                   this session's pair and holder are read or returned.
//   settle(key, outcome)  durably marks a kept intent's verified outcome,
//                   { thread } or { refused, reason? }; it is then not pending.
// An intent is { key, ship, voyage, role: { name, id }, peer: { name, id },
// binding, epoch, subject }.
//
// Order for each open: copy the input in the caller's turn, keep the intent,
// send it once, check the receipt, settle it, then look the new thread up with
// conversation() and check identity() names that thread and this pair before
// the route goes back. The route is the identity openThreadConversation
// (thread-conversation.cjs) takes. The endpoint the check used is not kept.
//
// The native handle is pinned to one holder when native builds it. Its
// holder() names that pin, as JSON { ship, role, binding, epoch } (role is the
// name), and must equal the pair's before the session starts and again in the
// same turn as every send, so a handle for another holder never sends: under
// another binding the Engine would open a second thread for the same key.
//
// Whatever the reply cannot prove stays pending: a lost or malformed reply, a
// native failure (it may have committed), or a receipt naming another holder.
// A retry settles only on success. The Engine refuses a stale binding, a
// permission or a role before it looks the key up, so a refusal on a retry
// says only that this attempt did nothing, never what the first one did.
// Nothing is sent again by itself. retry(key) sends the kept intent again, with
// its own key and subject, and only from the binding that kept it: the Engine
// keeps a binding's keys for that binding alone, so another holder would open a
// second thread. Keys are never matched by subject. pending() lists only the
// intents of this session's pair and holder.
//
// One key is in flight at most once across every session of a registry; the
// store's record refuses a key it already keeps. A session ends for good on
// stop(), when the Engine says its binding is gone, when its handle's pin
// stops naming its holder, and when a later holder of the role proves itself
// with a receipt. Stop is synchronous: nothing is sent
// after it, and an open in flight rejects at once. A reply that arrives after
// Stop is still checked and, when verified, settled, so a known outcome is never
// left unknown. Native replies and handles never leave this module; errors carry
// this module's own text, the key and, once verified, the thread.

const { verified } = require('./thread-delivery.cjs')

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/
const ulid = prefix => new RegExp(`^${prefix}_[0-9A-HJKMNP-TV-Z]{26}$`)
const ROLE = ulid('cr'), BINDING = ulid('bd'), THREAD = ulid('th')
const KEY = /^[\x21-\x7e]{1,128}$/
const SUBJECT_MAX = 200 // the Engine's text rule: 1 to 200 characters, not blank, no control characters
const CONTROL = /\p{Cc}/u
const PAIR = ['ship', 'voyage', 'role', 'peer', 'binding', 'epoch']
const INTENT = ['key', ...PAIR, 'subject']

class ThreadOpeningError extends Error {
  constructor(code, message, detail) {
    super(message)
    this.name = 'ThreadOpeningError'
    this.code = code
    if (detail) Object.assign(this, detail)
  }
}
const refuse = (code, message, detail) => { throw new ThreadOpeningError(code, message, detail) }
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x)

// A copy of the given fields, each read once. A getter that throws is a bad input.
function snapshot(x, keys, what, code = 'bad_input') {
  if (x === null || (typeof x !== 'object' && typeof x !== 'function')) refuse(code, `${what} is needed.`)
  const out = {}
  try {
    for (const k of keys) out[k] = x[k]
  } catch {
    refuse(code, `${what} could not be read.`)
  }
  return out
}

function pairOf(x, what, code) {
  const p = snapshot(x, PAIR, what, code)
  p.role = snapshot(p.role, ['name', 'id'], 'A role', code)
  p.peer = snapshot(p.peer, ['name', 'id'], 'A peer', code)
  const bad = field => refuse(code, `${what} has no valid ${field}.`)
  if (typeof p.ship !== 'string' || !SLUG.test(p.ship)) bad('ship')
  if (typeof p.voyage !== 'string' || !SLUG.test(p.voyage)) bad('Voyage')
  for (const side of ['role', 'peer']) {
    if (typeof p[side].name !== 'string' || !SLUG.test(p[side].name)) bad(`${side} name`)
    if (typeof p[side].id !== 'string' || !ROLE.test(p[side].id)) bad(`${side} id`)
  }
  if (p.peer.id === p.role.id || p.peer.name === p.role.name) refuse(code, 'The peer is this role.')
  if (typeof p.binding !== 'string' || !BINDING.test(p.binding)) bad('binding')
  if (!Number.isInteger(p.epoch) || p.epoch < 1 || p.epoch > 0xffffffff) bad('epoch')
  return p
}

function checkKey(key, code = 'bad_input') {
  if (typeof key !== 'string' || !KEY.test(key)) refuse(code, 'The key must be 1 to 128 printable ASCII characters, with no spaces.')
}
function checkSubject(subject, code = 'bad_input') {
  if (typeof subject !== 'string' || subject.trim() === '' || [...subject].length > SUBJECT_MAX || CONTROL.test(subject))
    refuse(code, `The subject must be 1 to ${SUBJECT_MAX} characters on one line.`)
}

const freezePair = p => ({ ...p, role: Object.freeze({ name: p.role.name, id: p.role.id }), peer: Object.freeze({ name: p.peer.name, id: p.peer.id }) })
const samePair = (a, b) => a.ship === b.ship && a.voyage === b.voyage && a.role.name === b.role.name && a.role.id === b.role.id &&
  a.peer.name === b.peer.name && a.peer.id === b.peer.id
const sameHolder = (a, b) => a.binding === b.binding && a.epoch === b.epoch

// A kept intent, as the store gave it back: exactly the fields an intent has.
function storedIntent(x) {
  if (!plain(x) || Object.keys(x).length !== INTENT.length || !INTENT.every(k => Object.hasOwn(x, k))) refuse('store', 'The store gave back an intent that is not one.')
  const p = pairOf(x, 'A kept intent', 'store')
  if (Object.keys(x.role).length !== 2 || Object.keys(x.peer).length !== 2) refuse('store', 'The store gave back an intent that is not one.')
  checkKey(x.key, 'store')
  checkSubject(x.subject, 'store')
  return Object.freeze({ key: x.key, ...freezePair(p), subject: x.subject })
}

// The identity native builds for a conversation: the thread, this role, the peer's id and this holder.
function matches(text, want) {
  let got
  try { got = JSON.parse(text) } catch { return false }
  const keys = ['ship', 'voyage', 'thread', 'role', 'peer', 'binding', 'epoch']
  if (!plain(got) || Object.keys(got).length !== keys.length || !keys.every(k => Object.hasOwn(got, k))) return false
  if (!plain(got.role) || Object.keys(got.role).length !== 2) return false
  return got.ship === want.ship && got.voyage === want.voyage && got.thread === want.thread &&
    got.role.name === want.role.name && got.role.id === want.role.id && got.peer === want.peer &&
    got.binding === want.binding && got.epoch === want.epoch
}

function createThreadOpenings({ store } = {}) {
  const kept = snapshot(store, ['record', 'pending', 'settle'], 'A store')
  if (!['record', 'pending', 'settle'].every(k => typeof kept[k] === 'function')) refuse('bad_input', 'The store needs record, pending and settle.')
  const keeper = (name, ...args) => Reflect.apply(kept[name], store, args)
  const busy = new Set()   // keys in flight, in every session
  const roles = new Map()  // role id -> { binding, epoch } the latest receipt proved
  const live = new Set()

  // A receipt names this holder: a later holder ends the earlier sessions of the role.
  function prove(s) {
    const held = roles.get(s.pair.role.id)
    if (held && held.epoch > s.pair.epoch) return
    roles.set(s.pair.role.id, { binding: s.pair.binding, epoch: s.pair.epoch })
    for (const other of live)
      if (other !== s && other.pair.role.id === s.pair.role.id && other.pair.epoch < s.pair.epoch) other.end('replaced')
  }

  function session({ threads, pair } = {}) {
    const given = freezePair(pairOf(pair, 'A pair', 'bad_input'))
    const held = roles.get(given.role.id)
    if (held && held.epoch > given.epoch) refuse('stale_holder', 'A later holder of this role has proved itself.')
    if (held && held.epoch === given.epoch && held.binding !== given.binding) refuse('bad_input', 'One epoch names one binding.')
    const native = snapshot(threads, ['openThread', 'conversation', 'holder'], 'SessionThreads')
    if (!['openThread', 'conversation', 'holder'].every(k => typeof native[k] === 'function')) refuse('bad_input', 'SessionThreads needs openThread, conversation and holder.')
    const call = (name, ...args) => Reflect.apply(native[name], threads, args)
    // The handle's pin is this pair's holder. A handle that cannot say is not.
    const pinned = () => {
      let got
      try { got = JSON.parse(call('holder')) } catch { return false }
      return plain(got) && Object.keys(got).length === 4 && ['ship', 'role', 'binding', 'epoch'].every(k => Object.hasOwn(got, k)) &&
        got.ship === given.ship && got.role === given.role.name && got.binding === given.binding && got.epoch === given.epoch
    }
    if (!pinned()) refuse('wrong_holder', 'The native handle is for another holder than this pair.')
    // Read in the same turn as whatever it guards: a send, or handing back kept subjects.
    const stillPinned = (message, detail) => {
      if (pinned()) return
      end('wrong_holder')
      refuse('wrong_holder', message, detail)
    }

    let reason = null
    let finish
    const ending = new Promise(resolve => { finish = resolve })
    const mine = new Set() // keys this session has in flight
    const s = { pair: given, end }
    live.add(s)

    function end(why) {
      if (reason !== null) return
      reason = why
      live.delete(s)
      finish(why)
    }
    const alive = detail => { if (reason !== null) refuse('ended', 'This session has ended.', { reason, ...detail }) }
    // A native call that a stop overtakes rejects at once; the call itself runs on.
    function race(p, detail) {
      p.catch(() => {})
      return Promise.race([p, ending.then(() => alive(detail))])
    }

    // Copy an open in the caller's turn, then keep it, send it and confirm it.
    function open(x) {
      let intent
      try {
        const i = snapshot(x, ['subject', 'key'], 'An opening')
        checkKey(i.key)
        checkSubject(i.subject)
        intent = Object.freeze({ key: i.key, ...given, subject: i.subject })
      } catch (e) { return Promise.reject(e) }
      return attempt(intent.key, () => record(intent), true)
    }

    function retry(key) {
      try { checkKey(key) } catch (e) { return Promise.reject(e) }
      return attempt(key, () => stored(key), false)
    }

    // first: the key was kept just now and never sent before, so a refusal is the whole answer.
    async function attempt(key, intentFor, first) {
      alive({ key })
      if (busy.has(key)) refuse('busy', 'An opening with this key is already in flight.', { key })
      busy.add(key)
      mine.add(key)
      let sent = false
      try {
        const intent = await race(Promise.resolve().then(intentFor), { key })
        alive({ key })
        stillPinned('The native handle is for another holder than this pair. Nothing was sent.', { key })
        const outcome = send(intent, first) // dispatches in this turn, right after the check
        sent = true
        const thread = await race(outcome, { key })
        return await confirm(intent, thread)
      } finally {
        if (!sent) { busy.delete(key); mine.delete(key) }
      }
    }

    async function record(intent) {
      alive({ key: intent.key })
      stillPinned('The opening was not kept because the holder changed.', { key: intent.key })
      let done
      try { done = await keeper('record', intent) } catch { refuse('store', 'The intent could not be kept, so nothing was sent.', { key: intent.key }) }
      if (done !== true) refuse('key_used', 'This key is already kept. Retry it by its key, or use a new key.', { key: intent.key })
      return intent
    }

    async function stored(key) {
      let list
      try { list = await keeper('pending') } catch { refuse('store', 'The kept intents could not be read.', { key }) }
      if (!Array.isArray(list)) refuse('store', 'The store gave back no list.', { key })
      const found = list.filter(x => plain(x) && x.key === key).map(storedIntent)
      if (found.length === 0) refuse('not_pending', 'No intent with this key is pending.', { key })
      if (found.length > 1) refuse('store', 'The store keeps this key twice.', { key })
      const intent = found[0]
      if (!samePair(intent, given)) refuse('wrong_pair', 'The kept intent is for another pair.', { key })
      if (!sameHolder(intent, given))
        refuse('stale_holder', 'Only the binding that kept this intent can retry it; it stays pending.', { key })
      return intent
    }

    // Sends one kept intent and settles what the receipt proves. It runs to its
    // end after a stop, so a verified outcome is still kept.
    async function send(intent, first) {
      const { key } = intent
      try {
        const unknown = () => refuse('unknown', 'The opening may or may not have happened. It stays pending; retry it by its key.', { key })
        let text
        try { text = await call('openThread', intent.voyage, intent.peer.name, intent.subject, key) } catch { unknown() }
        let reply
        try { reply = typeof text === 'string' ? JSON.parse(text) : undefined } catch { unknown() }
        let result
        try {
          result = verified(intent, reply, 'threads.open', key)
        } catch (e) {
          if (e.engine === undefined) {
            if (e.code === 'stale_holder') end('stale_holder')
            unknown()
          }
          prove(s)
          const refusal = { engine: e.engine, ...(e.reason !== undefined && { reason: e.reason }) }
          if (!first) {
            if (e.code === 'stale_holder') end('stale_holder')
            refuse('unknown', 'The retry was refused, which does not say whether the first send opened the thread. It stays pending.', { key, ...refusal })
          }
          await settle(key, { refused: e.engine, ...(e.reason !== undefined && { reason: e.reason }) }, refusal)
          if (e.code === 'stale_holder') {
            end('stale_holder')
            refuse('stale_holder', 'This session no longer holds the role.', { key, ...refusal })
          }
          refuse('refused', 'The Engine refused the opening.', { key, ...refusal })
        }
        if (!plain(result) || typeof result.thread !== 'string' || !THREAD.test(result.thread)) unknown()
        prove(s)
        await settle(key, { thread: result.thread }, { thread: result.thread })
        return result.thread
      } finally {
        busy.delete(key)
        mine.delete(key)
      }
    }

    async function settle(key, outcome, detail) {
      try { await keeper('settle', key, Object.freeze(outcome)) } catch {
        refuse('not_recorded', 'The outcome is known but could not be kept. It stays pending; retry it by its key.', { key, ...detail })
      }
    }

    // The new thread as a conversation between this exact pair, before its route goes back.
    async function confirm(intent, thread) {
      alive({ key: intent.key, thread })
      let endpoint
      try {
        endpoint = await race(Promise.resolve().then(() => call('conversation', intent.voyage, intent.peer.name, thread)), { key: intent.key, thread })
      } catch (e) {
        if (e instanceof ThreadOpeningError) throw e
        refuse('unavailable', 'The new thread could not be looked up.', { key: intent.key, thread })
      }
      alive({ key: intent.key, thread })
      const route = Object.freeze({ ship: given.ship, voyage: given.voyage, thread, role: given.role, peer: given.peer.id, binding: given.binding, epoch: given.epoch })
      let text
      try { text = Reflect.apply(endpoint.identity, endpoint, []) } catch { text = null }
      if (!matches(text, route)) refuse('mismatch', 'The new thread is not between this pair for this holder.', { key: intent.key, thread })
      return route
    }

    // The read races the session's end, and the session and its pin are checked
    // again once it is back: nothing kept goes out of a session that has ended.
    async function pending() {
      alive()
      stillPinned('The native handle is for another holder than this pair.')
      const unread = () => refuse('store', 'The kept intents could not be read.')
      let read
      try { read = Promise.resolve(keeper('pending')) } catch { unread() }
      let list
      try { list = await race(read) } catch { alive(); unread() }
      alive()
      stillPinned('The native handle is for another holder than this pair.')
      if (!Array.isArray(list)) refuse('store', 'The store gave back no list.')
      const ours = x => plain(x) && x.ship === given.ship && x.voyage === given.voyage && plain(x.role) && x.role.id === given.role.id &&
        plain(x.peer) && x.peer.id === given.peer.id && x.binding === given.binding && x.epoch === given.epoch
      const found = list.filter(ours).map(storedIntent)
      if (!found.every(x => samePair(x, given))) refuse('store', 'The store names this pair inconsistently.')
      return Object.freeze(found)
    }

    const status = () => Object.freeze({ state: reason === null ? 'open' : 'ended', ended: reason, inFlight: Object.freeze([...mine]) })

    return Object.freeze({
      open,
      retry,
      pending,
      stop() { end('stopped'); return status() },
      status,
      closed: ending,
    })
  }

  return Object.freeze({ session })
}

module.exports = { createThreadOpenings, ThreadOpeningError }
