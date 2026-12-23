'use strict'

// Main process only, and not yet wired or packaged. One bound role's side of
// one existing two-party Engine thread, over the pilot threads.* operations at
// version 1 (docs/amendments/A-010-crew-messaging.md; the types are in
// crates/marlotte-engine-api/src/ops/threads.rs, built with crew_messaging).
//
// Every call goes through the injected transport, which owns the credential.
// Nothing it returns is trusted until the receipt names this operation, this
// version and this holder: the role's caller id, binding and epoch. The client
// never polls, never reposts and never marks anything read. Reading records
// delivery to this role, as the Engine does on first fetch; read comes only
// from the Engine's read_at, never from delivery or a reply. Seen and replied
// are separate: each message lists its replies, the other party's messages
// naming it in reply_to, that this client has read, recovered or posted. An
// empty list means none so far. A reply always comes later in the thread, so
// it means unanswered only once read has gone from that message to a null
// nextAfter. A peer's message names in answers the message of this role that it
// replies to, when this client has read that message or was given it in
// displayed: rows an earlier client read and main kept, each { message, seq,
// from }. They are main's word, used only to tell whose message a reply names.
// They are kept apart from what this client read, recovered or posted, so one
// never lets post reply to it. The Engine's messages win: a displayed row they
// contradict names nothing. Without either, answers is null and replyTo still
// names the message. An error's text is always this module's own: nothing the
// transport throws or returns is copied into it.

const { createHash } = require('node:crypto')

const V = 1
const OWNER = 'owner'
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/
const ulid = prefix => new RegExp(`^${prefix}_[0-9A-HJKMNP-TV-Z]{26}$`)
const ROLE = ulid('cr'), BINDING = ulid('bd'), THREAD = ulid('th'), MESSAGE = ulid('ms'), RECEIPT = ulid('rc')
const KEY = /^[\x21-\x7e]{1,128}$/ // the Engine's idempotency key: printable ASCII, no spaces
const KINDS = new Set(['message', 'request', 'proposal'])
const BODY_MAX = 4096
const LIMIT_MAX = 500
const TOKEN = /^[a-z][a-z0-9_]{0,63}$/ // an Engine error code or reason
const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex')

class ThreadDeliveryError extends Error {
  constructor(code, message, detail) {
    super(message)
    this.name = 'ThreadDeliveryError'
    this.code = code
    if (detail) Object.assign(this, detail)
  }
}
// The errors this module raised, as opposed to anything a transport threw.
const ours = new WeakSet()
const fail = (code, message, detail) => {
  const error = new ThreadDeliveryError(code, message, detail)
  ours.add(error)
  throw error
}
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const count = (x, min, max) => Number.isInteger(x) && x >= min && x <= max
const malformed = what => fail('malformed', `The Engine's reply is not a valid ${what}.`)

function identity(x) {
  if (!plain(x) || !plain(x.role)) fail('bad_identity', 'The client needs a ship, Voyage, role, binding, epoch, peer and thread.')
  const { ship, voyage, role, binding, epoch, peer, thread } = x
  const bad = what => fail('bad_identity', `The ${what} is missing or malformed.`)
  if (typeof ship !== 'string' || !SLUG.test(ship)) bad('ship')
  if (typeof voyage !== 'string' || !SLUG.test(voyage)) bad('Voyage')
  if (typeof role.id !== 'string' || !ROLE.test(role.id)) bad('role id')
  if (typeof role.name !== 'string' || !SLUG.test(role.name)) bad('role name')
  if (typeof binding !== 'string' || !BINDING.test(binding)) bad('binding')
  if (!count(epoch, 1, 0xffffffff)) bad('epoch')
  if (peer !== OWNER && !(typeof peer === 'string' && ROLE.test(peer))) bad('peer')
  if (peer === role.id) fail('bad_identity', 'The peer is this role.')
  if (typeof thread !== 'string' || !THREAD.test(thread)) bad('thread')
  return Object.freeze({ ship, voyage, role: Object.freeze({ id: role.id, name: role.name }), binding, epoch, peer, thread })
}

// The result of a verified success. A refusal is definitive, and carries the
// Engine's code as `engine`, only once its receipt names this holder and this
// call's key. A binding's refusal receipt names the key by its sha256; a
// success receipt leaves it out (engine.rs, dispatch and refuse_credential).
function verified(id, reply, op, key) {
  const hash = key === undefined ? undefined : sha256(key)
  if (!plain(reply) || typeof reply.ok !== 'boolean' || !plain(reply.receipt)) fail('bad_receipt', 'The reply carries no receipt.')
  const r = reply.receipt
  if (r.op !== op || r.v !== V) fail('bad_receipt', `The receipt is not for ${op} version ${V}.`)
  if (!plain(r.caller)) fail('bad_receipt', 'The receipt names no caller.')
  if (reply.ok) {
    if (typeof r.id !== 'string' || !RECEIPT.test(r.id) || r.outcome !== 'ok' || !plain(reply.result) || reply.error !== undefined)
      fail('bad_receipt', 'The receipt does not record a success.')
    holder(id, r.caller)
    if (r.caller.key_sha256 !== undefined && r.caller.key_sha256 !== hash) fail('bad_receipt', 'The receipt names another call.')
    return reply.result
  }
  const e = reply.error
  // A refusal over its rate keeps no receipt, and its id is left out (A-010, refusal receipts).
  if (!plain(e) || typeof e.code !== 'string' || !TOKEN.test(e.code) || r.outcome !== e.code || reply.result !== undefined ||
      (e.reason !== undefined && !(typeof e.reason === 'string' && TOKEN.test(e.reason))) ||
      (r.id !== undefined && !(typeof r.id === 'string' && RECEIPT.test(r.id))))
    fail('bad_receipt', 'The receipt does not record this refusal.')
  // An unknown binding is refused before the Engine knows the caller, so its
  // receipt names only the caller the transport asserted: never verifiable as
  // this holder's, so never definitive.
  if (e.reason === 'unknown_binding') fail('stale_holder', "The Engine does not know this session's binding.", { reason: e.reason })
  holder(id, r.caller)
  if (r.caller.key_sha256 !== hash) fail('bad_receipt', 'The refusal names another call.')
  const refusal = { engine: e.code, ...(e.reason !== undefined && { reason: e.reason }) }
  if (e.reason === 'binding_ended') fail('stale_holder', 'This session no longer holds the role.', refusal)
  if (e.reason === 'not_participant') fail('wrong_thread', 'This role is not in that thread.', refusal)
  fail('refused', 'The Engine refused the call.', refusal)
}

function holder(id, caller) {
  if (caller.kind !== 'agent' || caller.id !== `${id.role.name}@${id.ship}`) fail('bad_receipt', 'The receipt names another caller.')
  if (caller.binding !== id.binding || caller.epoch !== id.epoch) fail('stale_holder', 'The receipt names another holder of the role.')
}

function createThreadClient({ transport, displayed = [], ...given } = {}) {
  return threadClient(identity(given), transport, displayed, verified)
}

// Main only. A distinct constructor so no role route can opt into an owner
// receipt by adding a field to its identity. Always require attach before read:
// the owner could otherwise fetch messages from a different pair.
function ownerThreadClient({ ship, voyage, peer, thread, transport, expected }) {
  if (![ship, voyage].every(x => typeof x === 'string' && SLUG.test(x)) ||
      typeof peer !== 'string' || !ROLE.test(peer) || typeof thread !== 'string' || !THREAD.test(thread))
    fail('bad_identity', 'The owner needs an exact Voyage, role and thread.')
  if (expected !== undefined) {
    const { role, binding, epoch } = expected
    if (typeof role !== 'string' || !SLUG.test(role) || typeof binding !== 'string' ||
        !BINDING.test(binding) || !count(epoch, 1, 0xffffffff))
      fail('bad_identity', 'The selected crew session is unavailable.')
    expected = Object.freeze({ ship, voyage, role, binding, epoch })
  }
  return threadClient({ ship, voyage, peer, thread, expected, role: { id: OWNER } }, transport, [], ownerResult)
}

// As by_owner in crates/marlotte-engine-client/src/owner_calls/call.rs: the
// proved owner over the socket through the owner token file, never an asserted
// person, another caller or a binding.
function ownerResult(_, reply, op) {
  const r = plain(reply) && plain(reply.receipt) ? reply.receipt : undefined
  const caller = plain(r?.caller) ? r.caller : undefined
  if (r?.op !== op || r.v !== V || typeof r.id !== 'string' || !RECEIPT.test(r.id) ||
      caller?.kind !== 'person' || caller.id !== OWNER || caller.authenticated !== true ||
      caller.via !== 'socket' || r.owner_channel !== 'file' ||
      r.authorization !== undefined || r.rule !== undefined ||
      caller.device !== undefined || caller.key_sha256 !== undefined ||
      caller.binding !== undefined || caller.epoch !== undefined)
    fail('bad_receipt', 'No verified owner result.')
  if (op === 'threads.post_to_holder' && reply.ok === false && reply.result === undefined &&
      reply.error?.code === 'refused' && r.outcome === 'refused' && reply.error.reason === 'holder_changed')
    fail('stale_holder', 'The selected session changed.', {engine:'refused',reason:'holder_changed'})
  if (reply.ok !== true || reply.error !== undefined || !plain(reply.result) || r.outcome !== 'ok')
    fail('bad_receipt', 'No verified owner result.')
  return reply.result
}

function threadClient(id, transport, displayed, check) {
  if (typeof transport !== 'function') fail('bad_identity', 'The client needs a transport.')
  const seen = new Map() // message id -> { seq, mine }: read, recovered or posted here, in this thread only
  const told = new Map() // the same for displayed, for attribution alone
  const places = new Set()
  if (!Array.isArray(displayed)) fail('bad_input', 'displayed must be a list of messages.')
  for (const row of displayed) {
    const { message, seq, from } = plain(row) ? row : {}
    if (typeof message !== 'string' || !MESSAGE.test(message) || !count(seq, 1, Number.MAX_SAFE_INTEGER) ||
        (from !== 'me' && from !== 'peer') || told.has(message) || places.has(seq)) fail('bad_input', 'A displayed message is malformed or repeated.')
    told.set(message, { seq, mine: from === 'me' })
    places.add(seq)
  }
  const links = new Map() // message id -> Map of the messages naming it in reply_to -> mine
  let attached = false

  // One verified call. A transport failure becomes `transport`, with none of its text.
  async function call(op, input, key) {
    let reply
    try {
      reply = await transport(Object.freeze({ op, v: V, input, ...(key !== undefined && { idempotency_key: key }) }))
    } catch {
      fail('transport', 'The Engine did not answer.')
    }
    return check(id, reply, op, key)
  }
  // A public method fails only with this module's own errors.
  const sealed = method => async (...args) => {
    try {
      return await method(...args)
    } catch (error) {
      if (ours.has(error)) throw error
      fail('malformed', "The Engine's reply could not be read.")
    }
  }
  const ready = () => { if (!attached) fail('not_attached', 'Attach to the thread before using it.') }

  // One binding is one holder of one role at one epoch, and a role's epoch names one binding
  // (crew.rs bind). Evidence in one reply that breaks either is malformed.
  function ledger() {
    const byBinding = new Map([[id.binding, { party: id.role.id, epoch: id.epoch }]])
    const byEpoch = new Map([[`${id.role.id} ${id.epoch}`, id.binding]])
    return (party, binding, epoch) => {
      if (typeof binding !== 'string' || !BINDING.test(binding)) malformed('message')
      const known = byBinding.get(binding) ?? { party, epoch: undefined }
      if (known.party !== party) malformed('message')
      if (epoch !== undefined) {
        if (!count(epoch, 1, 0xffffffff) || (known.epoch ?? epoch) !== epoch ||
            (byEpoch.get(`${party} ${epoch}`) ?? binding) !== binding) malformed('message')
        known.epoch = epoch
        byEpoch.set(`${party} ${epoch}`, binding)
      }
      byBinding.set(binding, known)
    }
  }

  // Whether main displayed `message` as this role's, before `seq`, and nothing the
  // Engine sent (`known`, which does not hold the message) has its place.
  function displayedMine(message, seq, known) {
    const row = told.get(message)
    return !!row?.mine && row.seq < seq && ![...known.values()].some(m => m.seq === row.seq)
  }

  // Session evidence: a role posts only through a binding, so its message names that binding
  // and epoch; the owner's names neither. Delivery names the binding that first fetched the
  // message, with no epoch, and the owner's delivery names none. Read and reply belong to the
  // role and name no session.
  function shown(m, before, note) {
    if (!plain(m) || typeof m.message !== 'string' || !MESSAGE.test(m.message) || !count(m.seq, 1, Number.MAX_SAFE_INTEGER) ||
        !KINDS.has(m.kind) || typeof m.body !== 'string' || typeof m.posted_at !== 'string' || !Array.isArray(m.states))
      malformed('message')
    // The Engine leaves refs out when there are none.
    const refs = m.refs === undefined ? [] : m.refs
    if (!Array.isArray(refs) || !refs.every(ref => plain(ref) && typeof ref.kind === 'string' && typeof ref.id === 'string' &&
        [ref.sha256, ref.title].every(x => x === undefined || typeof x === 'string'))) malformed('message')
    const mine = m.from === id.role.id
    if (!mine && m.from !== id.peer) fail('wrong_thread', 'A message comes from outside this thread.')
    if (m.from === OWNER) {
      if (m.from_binding !== undefined || m.from_epoch !== undefined) malformed('message')
    } else {
      if (m.from_epoch === undefined) malformed('message')
      note(m.from, m.from_binding, m.from_epoch)
    }
    if (mine && m.from_epoch > id.epoch) fail('stale_holder', 'A later holder of this role has posted here.')
    for (const ref of [m.reply_to, m.corrects]) if (ref !== undefined && !(typeof ref === 'string' && MESSAGE.test(ref))) malformed('message')
    // One recipient, the other party.
    const to = mine ? id.peer : id.role.id
    if (m.states.length !== 1 || !plain(m.states[0]) || m.states[0].party !== to) malformed('message')
    const s = m.states[0]
    for (const at of [s.delivered_at, s.read_at]) if (at !== undefined && typeof at !== 'string') malformed('message')
    const delivered = s.delivered_at !== undefined, read = s.read_at !== undefined
    if (to === OWNER ? s.delivered_binding !== undefined : delivered !== (s.delivered_binding !== undefined)) malformed('message')
    if (s.delivered_binding !== undefined) note(to, s.delivered_binding)
    // threads.read records delivery to the caller before it answers.
    if (!mine && !delivered) malformed('message')
    const target = m.reply_to === undefined ? undefined : before.get(m.reply_to)
    if (target && target.seq >= m.seq) malformed('message')
    return {
      message: m.message, seq: m.seq, from: mine ? 'me' : 'peer', kind: m.kind, body: m.body, refs,
      replyTo: m.reply_to ?? null, corrects: m.corrects ?? null, postedAt: m.posted_at,
      // Explicit only: the peer named one of this role's messages in reply_to.
      answers: !mine && (target ? target.mine : displayedMine(m.reply_to, m.seq, before)) ? m.reply_to : null,
      fromBinding: m.from_binding ?? null, fromEpoch: m.from_epoch ?? null, deliveredBinding: s.delivered_binding ?? null,
      delivered, read,
      ...(mine && { earlierHolder: m.from_binding !== id.binding }),
    }
  }

  function link(target, message, mine) {
    if (!links.has(target)) links.set(target, new Map())
    links.get(target).set(message, mine)
  }

  function remember(list) {
    for (const m of list) {
      seen.set(m.message, { seq: m.seq, mine: m.from === 'me' })
      if (m.replyTo !== null) link(m.replyTo, m.message, m.from === 'me')
    }
  }

  function statuses(list) {
    for (const m of list) {
      // Only the other party's: a party naming its own message has not answered it.
      m.replies = [...links.get(m.message) ?? []].filter(([, mine]) => mine !== (m.from === 'me')).map(([message]) => message)
      // This role's own delivery or read, whether or not it has replied.
      if (m.from !== 'me') { m.status = m.read ? 'read' : 'delivered'; continue }
      m.status = m.replies.length ? 'replied' : m.read ? 'read' : m.delivered ? 'delivered' : 'pending'
    }
    return list
  }

  async function attach() {
    const result = await call('threads.list', { scope: { ship: id.ship, voyage: id.voyage } })
    if (!Array.isArray(result.threads)) malformed('thread list')
    const matches = result.threads.filter(t => plain(t) && t.thread === id.thread)
    if (matches.length !== 1) fail('wrong_thread', "The thread is not one of this role's threads in this Voyage.")
    const t = matches[0]
    const scope = t.scope
    if (!plain(scope) || scope.ship !== id.ship || scope.voyage !== id.voyage || Object.keys(scope).length !== 2)
      fail('wrong_thread', 'The thread belongs to another scope.')
    const parties = Array.isArray(t.participants) ? t.participants.map(p => plain(p) ? p.party : undefined) : []
    if (parties.length !== 2 || !parties.includes(id.role.id) || !parties.includes(id.peer))
      fail('wrong_thread', 'The thread is not between this role and its peer alone.')
    attached = true
    return { thread: id.thread, subject: typeof t.subject === 'string' ? t.subject : '', unread: count(t.unread, 0, Number.MAX_SAFE_INTEGER) ? t.unread : 0 }
  }

  // Messages after `after`. Records them delivered to this role; marks nothing read.
  async function read({ after, limit } = {}) {
    ready()
    if (after !== undefined && !count(after, 0, Number.MAX_SAFE_INTEGER)) fail('bad_input', 'after must be a message number.')
    if (limit !== undefined && !count(limit, 1, LIMIT_MAX)) fail('bad_input', `limit must be from 1 to ${LIMIT_MAX}.`)
    const input = { thread: id.thread, ...(after !== undefined && { after }), ...(limit !== undefined && { limit }) }
    const result = await call('threads.read', input)
    if (result.thread !== id.thread) fail('wrong_thread', 'The reply is for another thread.')
    if (!Array.isArray(result.messages) || result.messages.length > (limit ?? 100)) malformed('page of messages')
    // The whole page is indexed first, so a reply_to naming a later message in it is caught too.
    const page = new Map(seen)
    for (const m of result.messages) if (plain(m)) page.set(m.message, { seq: m.seq, mine: m.from === id.role.id })
    const list = []
    const note = ledger()
    let last = after ?? 0
    for (const m of result.messages) {
      const one = shown(m, page, note)
      if (one.seq <= last) malformed('page of messages')
      last = one.seq
      list.push(one)
    }
    const next = result.next_after
    if (next !== undefined && !(list.length && next === last)) malformed('page of messages')
    remember(list)
    return { messages: statuses(list), nextAfter: next ?? null }
  }

  // Posts once with the caller's stable key. When the outcome is unknown the
  // error says so and carries the key: recover by it, and resend only with it.
  async function post({ key, body, kind = 'message', replyTo } = {}) {
    ready()
    if (typeof key !== 'string' || !KEY.test(key)) fail('bad_input', 'The key must be 1 to 128 printable ASCII characters, with no spaces.')
    if (typeof body !== 'string' || body.trim() === '' || Buffer.byteLength(body, 'utf8') > BODY_MAX) fail('bad_input', `The body must be 1 to ${BODY_MAX} bytes.`)
    if (!KINDS.has(kind)) fail('bad_input', 'kind must be message, request or proposal.')
    if (replyTo !== undefined && !(typeof replyTo === 'string' && seen.has(replyTo)))
      fail('unrelated_reply', 'Reply only to a message read in this thread.')
    const input = { thread: id.thread, kind, body, ...(replyTo !== undefined && { reply_to: replyTo }) }
    let result
    try {
      result = id.expected
        ? await call('threads.post_to_holder', {expected:id.expected, message:input}, key)
        : await call('threads.post', input, key)
      if (typeof result.message !== 'string' || !MESSAGE.test(result.message) || !count(result.seq, 1, Number.MAX_SAFE_INTEGER))
        malformed('post')
    } catch (error) {
      // Only a verified refusal posted nothing. Anything else may have posted.
      const unknown = { key, outcome: 'unknown' }
      if (!ours.has(error)) fail('malformed', "The Engine's reply could not be read.", unknown)
      if (error.code === 'transport') fail('unknown_outcome', 'The post may or may not have been made. Recover it by its key.', unknown)
      if (error.engine === undefined) Object.assign(error, unknown)
      throw error
    }
    seen.set(result.message, { seq: result.seq, mine: true })
    if (replyTo !== undefined) link(replyTo, result.message, true)
    return { message: result.message, seq: result.seq, key }
  }

  // This role's message posted with exactly this key, by any holder, or
  // { found: false }: then nothing was posted, and the same key may be sent again.
  async function recover({ key } = {}) {
    ready()
    if (typeof key !== 'string' || !KEY.test(key)) fail('bad_input', 'The key must be 1 to 128 printable ASCII characters, with no spaces.')
    const result = await call('threads.read', { thread: id.thread, key })
    if (result.thread !== id.thread) fail('wrong_thread', 'The reply is for another thread.')
    if (!Array.isArray(result.messages) || result.messages.length > 1 || result.next_after !== undefined) malformed('lookup by key')
    if (result.messages.length === 0) return { found: false, key }
    const one = shown(result.messages[0], seen, ledger())
    if (one.from !== 'me') malformed('lookup by key')
    remember([one])
    return { found: true, key, message: statuses([one])[0] }
  }

  return Object.freeze({ attach: sealed(attach), read: sealed(read), post: sealed(post), recover: sealed(recover) })
}

// Compares a reply linked to a request, both as read returned them, with the sessions expected
// to have posted the request (sender) and fetched and answered it (recipient), each a
// { binding, epoch } or null for the owner. Each answer is 'match', 'mismatch', or 'unknown'
// where the Engine recorded no session: the owner, a request not yet fetched, or a pair that
// is not a link. Delivery records a binding without an epoch, and shows a fetch, not
// acceptance. Read state and the reply link belong to the role, so nothing here is about
// who read anything.
function compareLink({ request, reply, sender, recipient } = {}) {
  for (const expected of [sender, recipient])
    if (expected !== null && !(plain(expected) && typeof expected.binding === 'string' && BINDING.test(expected.binding) &&
        count(expected.epoch, 1, 0xffffffff))) fail('bad_input', 'Each expected session is a binding and an epoch, or null for the owner.')
  const message = x => plain(x) && typeof x.message === 'string' && MESSAGE.test(x.message) && count(x.seq, 1, Number.MAX_SAFE_INTEGER) &&
    ['fromBinding', 'fromEpoch', 'deliveredBinding'].every(k => k in x)
  if (!message(request) || !message(reply)) fail('bad_input', 'Compare two messages that read returned.')
  const linked = reply.replyTo === request.message && reply.from !== request.from && reply.seq > request.seq
  const posted = (m, expected) => !linked || !expected || m.fromBinding === null ? 'unknown'
    : m.fromBinding === expected.binding && m.fromEpoch === expected.epoch ? 'match' : 'mismatch'
  return {
    linked,
    requestPostedBy: posted(request, sender),
    requestDeliveredTo: !linked || !recipient || request.deliveredBinding === null ? 'unknown'
      : request.deliveredBinding === recipient.binding ? 'match' : 'mismatch',
    replyPostedBy: posted(reply, recipient),
  }
}

// verified is shared so an explicit open checks its receipt the same way (thread-opening.cjs).
module.exports = { ownerThreadClient, ownerResult, createThreadClient, compareLink, ThreadDeliveryError, verified }
