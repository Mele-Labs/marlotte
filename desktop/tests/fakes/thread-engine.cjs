'use strict'
// An in-memory stand-in for the pilot Engine's threads.* operations at
// version 1, as A-010 and crates/marlotte-engine/src/registry/threads.rs
// describe them, for one Ship. It holds no token: a transport is made for a
// binding id, as the real transport would present that binding's credential.
// It contacts nothing and starts no process or timer.

const { createHash } = require('node:crypto')

const CROCKFORD = /^[0-9A-HJKMNP-TV-Z]{26}$/
const OWNER = 'owner'

function fakeThreadEngine({ ship = 'marlotte' } = {}) {
  let n = 0
  const next = prefix => { const id = `${prefix}_${String(++n).padStart(26, '0')}`; if (!CROCKFORD.test(id.slice(3))) throw Error('id'); return id }
  const at = () => new Date(Date.UTC(2026, 11, 21, 12, 0, n)).toISOString()
  const roles = new Map()    // cr_ -> { name }
  const bindings = new Map() // bd_ -> { role, epoch, ended }
  const threads = new Map()  // th_ -> { subject, scope, parties, messages: [] }
  const calls = []
  let lose = 0               // replies to drop after the call commits
  const opens = new Map()    // binding + key -> { canonical, thread }: the Engine keeps a binding's keys for it alone
  let keys = 0

  function role(name) {
    const id = next('cr')
    roles.set(id, { name })
    return id
  }
  // Binds the role at its next epoch, ending its live binding.
  function bind(roleId) {
    let epoch = 0
    for (const b of bindings.values()) if (b.role === roleId) { epoch = Math.max(epoch, b.epoch); b.ended = true }
    const id = next('bd')
    bindings.set(id, { role: roleId, epoch: epoch + 1, ended: false })
    return { binding: id, epoch: epoch + 1 }
  }
  function open(scope, parties, subject = 'Handover') {
    const id = next('th')
    threads.set(id, { subject, scope: { ...scope }, parties: [...parties], messages: [] })
    return id
  }

  const refuse = (code, message, reason) => ({ code, message, ...(reason && { reason }) })
  function receipt(op, v, caller, outcome) {
    return { id: next('rc'), op, v, caller, ...(caller.kind==='person' && caller.authenticated ? {owner_channel:'file'} : {}), at: at(), outcome }
  }

  function dispatch(bindingId, call) {
    // The owner, proved by the owner token, takes part as `owner`.
    const b = bindingId === OWNER ? { role: OWNER, epoch: undefined, ended: false } : bindings.get(bindingId)
    if (!b) return { error: refuse('forbidden', 'That binding token matches no binding.', 'unknown_binding'), caller: { kind: 'person', id: 'owner', via: 'socket' } }
    const caller = bindingId === OWNER
      ? { kind: 'person', id: 'owner', via: 'socket', authenticated: true }
      : { kind: 'agent', id: `${roles.get(b.role).name}@${ship}`, via: 'socket', binding: bindingId, epoch: b.epoch }
    if (b.ended) return { error: refuse('forbidden', 'This binding has ended.', 'binding_ended'), caller }
    const me = b.role
    const { op, v, input = {} } = call
    if (v !== 1) return { error: refuse('unknown_op', `There is no operation ${op} version ${v}.`), caller }
    const thread = input.thread && threads.get(input.thread)
    const party = t => t && t.parties.includes(me)
    if (op === 'threads.list') {
      const list = []
      for (const [id, t] of threads) {
        if (!party(t)) continue
        if (input.scope && (t.scope.ship !== input.scope.ship || (t.scope.voyage ?? null) !== (input.scope.voyage ?? null))) continue
        const unread = t.messages.filter(m => m.states[me] && !m.states[me].read_at)
        list.push({ thread: id, subject: t.subject, scope: t.scope, participants: t.parties.map(p => ({ party: p })), opened_at: at(),
          unread: unread.length, unread_from: [...new Set(unread.map(m => m.from))] })
      }
      return { result: { threads: list }, caller }
    }
    if (op === 'threads.open') {
      const key = call.idempotency_key
      const canonical = JSON.stringify([input.scope, input.subject, input.with])
      const remembered = key !== undefined && opens.get(`${bindingId} ${key}`)
      if (remembered) return remembered.canonical === canonical
        ? { result: { thread: remembered.thread }, caller }
        : { error: refuse('refused', 'This key names a different call.', 'idempotency_key_reused'), caller }
      const named = input.with?.[0]?.role
      const peer = [...roles].find(([, r]) => r.name === named)?.[0]
      if (!peer || peer === me || input.with.length !== 1) return { error: refuse('bad_input', 'with must name one other role.'), caller }
      const id = open(input.scope, [me, peer], input.subject)
      if (key !== undefined) opens.set(`${bindingId} ${key}`, { canonical, thread: id })
      return { result: { thread: id }, caller }
    }
    if (!party(thread)) return { error: refuse('forbidden', 'This role is not in that thread.', 'not_participant'), caller }
    if (op === 'threads.post') {
      const key = call.idempotency_key
      if (!key) return { error: refuse('bad_input', 'threads.post needs an idempotency key.'), caller }
      const canonical = JSON.stringify([input.thread, input.kind, input.body, input.reply_to ?? null])
      const earlier = [...threads.values()].flatMap(t => t.messages).find(m => m.from === me && m.key === key)
      if (earlier) return earlier.canonical === canonical
        ? { result: { message: earlier.message, seq: earlier.seq }, caller }
        : { error: refuse('refused', 'This key names a different call.', 'idempotency_key_reused'), caller }
      if (input.reply_to && !thread.messages.some(m => m.message === input.reply_to))
        return { error: refuse('bad_input', 'reply_to must be a message in this thread.'), caller }
      const m = { message: next('ms'), seq: thread.messages.length + 1, from: me,
        ...(me !== OWNER && { from_binding: bindingId, from_epoch: b.epoch }),
        kind: input.kind, body: input.body, refs: [], reply_to: input.reply_to, posted_at: at(), key, canonical,
        states: Object.fromEntries(thread.parties.filter(p => p !== me).map(p => [p, {}])) }
      thread.messages.push(m)
      return { result: { message: m.message, seq: m.seq }, caller }
    }
    if (op === 'threads.read') {
      const limit = input.limit ?? 100
      const rows = input.key !== undefined
        ? thread.messages.filter(m => m.from === me && m.key === input.key)
        : thread.messages.filter(m => m.seq > (input.after ?? 0)).slice(0, limit + 1)
      const more = input.key === undefined && rows.length > limit
      if (more) rows.length = limit
      for (const m of rows) if (m.states[me] && !m.states[me].delivered_at) Object.assign(m.states[me], { delivered_at: at(), ...(bindingId !== OWNER && { delivered_binding: bindingId }) })
      const messages = rows.map(m => ({
        message: m.message, seq: m.seq, from: m.from, ...(m.from_binding && { from_binding: m.from_binding, from_epoch: m.from_epoch }), kind: m.kind, body: m.body,
        // As threads.rs serializes them: empty refs and absent options are left out.
        ...(m.refs.length && { refs: m.refs }), ...(m.reply_to && { reply_to: m.reply_to }), posted_at: m.posted_at,
        states: Object.entries(m.states).map(([p, s]) => ({ party: p, ...s })),
      }))
      return { result: { thread: input.thread, messages, ...(more && { next_after: rows[rows.length - 1].seq }) }, caller }
    }
    if (op === 'threads.mark_read') {
      const through = thread.messages.find(m => m.message === input.through)
      if (!through) return { error: refuse('bad_input', 'through must be a message in this thread.'), caller }
      let moved = false
      for (const m of thread.messages) if (m.seq <= through.seq && m.states[me] && !m.states[me].read_at) { m.states[me].read_at = at(); moved = true }
      return { result: { read_through: through.seq, moved }, caller }
    }
    return { error: refuse('unknown_op', `There is no operation ${op}.`), caller }
  }

  // The transport the real client would get for this binding. The reply is a
  // deep copy, as if it had crossed a process boundary.
  function transportFor(bindingId) {
    return async call => {
      calls.push(JSON.parse(JSON.stringify({ binding: bindingId, ...call })))
      const { result, error, caller } = dispatch(bindingId, JSON.parse(JSON.stringify(call)))
      // A binding's refusal receipt names the call's key by its sha256; a success leaves it out.
      const refused = caller.binding && call.idempotency_key !== undefined
        ? { ...caller, key_sha256: createHash('sha256').update(call.idempotency_key).digest('hex') } : caller
      const reply = error
        ? { ok: false, error, receipt: receipt(call.op, call.v, refused, error.code) }
        : { ok: true, result, receipt: receipt(call.op, call.v, caller, 'ok') }
      if (lose > 0) { lose--; throw Error('The reply was lost.') }
      return JSON.parse(JSON.stringify(reply))
    }
  }

  return {
    ship, role, bind, open, transportFor, calls, OWNER,
    // The next `count` calls commit, then their replies are lost.
    loseReplies(count = 1) { lose = count },
    // A peer's direct actions, as its own session would make them.
    as(bindingId) {
      const t = transportFor(bindingId)
      return {
        post: (thread, body, { key, reply_to, kind = 'message' } = {}) =>
          t({ op: 'threads.post', v: 1, input: { thread, kind, body, ...(reply_to && { reply_to }) }, idempotency_key: key ?? `peer-${++keys}` }),
        read: thread => t({ op: 'threads.read', v: 1, input: { thread } }),
        markRead: (thread, through) => t({ op: 'threads.mark_read', v: 1, input: { thread, through } }),
      }
    },
    state(thread, message, party) {
      const m = threads.get(thread).messages.find(x => x.message === message)
      return m && { ...m.states[party] }
    },
  }
}

module.exports = { fakeThreadEngine }
