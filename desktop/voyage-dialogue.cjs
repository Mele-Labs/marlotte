'use strict'

// Main only, local pilot. Trusted main supplies the target and pins the draft
// to a work revision. No renderer selection of a thread, operation or key.
// The Engine addresses roles, so a successor can read the history. Do not
// enable for live use until this is visible and the send boundary is reviewed.
const { ownerThreadClient, ownerResult } = require('./thread-delivery.cjs')
const { dialogueOutbox } = require('./dialogue-outbox.cjs')
const need = ok => { if (!ok) throw Error('Voyage conversation unavailable') }

async function voyageDialogue({ ship, voyage, name, peer, binding, epoch, conversation, workKey,
  storage, transport, current, roleHistory=false }) {
  need([ship, voyage, name].every(x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(x)))
  const outbox = dialogueOutbox(storage,{ship,voyage,peer,binding,epoch,workKey,roleHistory})
  need(Number.isSafeInteger(conversation) && typeof workKey === 'string' && workKey.length > 0)
  need(typeof binding === 'string' && Number.isSafeInteger(epoch) && epoch > 0)
  const scope = { ship, voyage }
  const check = () => need(current() === true)
  async function call(request) {
    check()
    const reply = await transport(request)
    check()
    return reply
  }
  const changed = new Error('Voyage conversation unavailable')
  async function held() {
    const op = 'crew.roles'
    const roster = ownerResult(null, await call({op,v:1,input:{scope:{ship}}}), op)
    const matches = roster.roles.filter(r => r.ship === ship && r.name === name)
    const seat = matches[0]
    need(matches.length === 1 && seat.role.id === peer)
    if (!seat.holder || seat.holder.binding !== binding || seat.holder.epoch !== epoch) throw changed
  }
  await held()
  const op = 'threads.open'
  const opened = ownerResult(null, await call({op,v:1,idempotency_key:outbox.openKey,
    input:{scope,with:[{ship,role:name}],subject:'Voyage conversation'}}), op)
  const client = ownerThreadClient({ ...scope, peer, thread:opened.thread, transport:call,
    expected:{role:name,binding,epoch} })
  await client.attach()
  const thread = opened.thread
  const topic = Object.freeze({workKey,conversation})
  let retry, unsettled
  // Main only: the last request this session posted, with its exact body.
  // Any later send attempt clears it, whatever its outcome.
  let proposed
  async function send(request) {
    proposed = undefined
    need(request.action === 'send' && request.role === name && request.conversation === conversation &&
      request.workKey === workKey && !request.local && typeof request.text === 'string')
    const body = request.text
    try { await held() } catch (error) {
      return {refused:error === changed ? 'recipient_changed' : 'work'}
    }
    let intent = outbox.load(thread)
    if (retry || intent || unsettled) {
      // Only a fresh, explicit press can retry the identical draft after a
      // lookup found no post. A late commit still has the exact same key.
      need(intent && retry === intent.key && intent.body === body)
      retry = undefined
    } else intent = outbox.reserve(thread,body)
    unsettled = intent
    try {
      const posted = await client.post({key:intent.key,body,kind:'request'})
      outbox.settle(thread,intent)
      unsettled = undefined
      proposed = Object.freeze({request:posted.message,body})
      return {ok:true}
    } catch (error) {
      // Leave the draft with its original assignment. Never offer it to the
      // replacement, even if it occupies the same role in the same Voyage.
      if (error.code === 'stale_holder' && error.reason === 'holder_changed' && error.engine === 'refused')
        return {refused:'recipient_changed'}
      // Even a local failure after commit needs a lookup, never a retry.
      return {refused:'unknown'}
    }
  }
  async function complete() {
    await held()
    const messages = []
    let after
    do {
      const page = await client.read({after})
      messages.push(...page.messages)
      after = page.nextAfter
    } while (after !== null)
    await held()
    return messages
  }
  async function history() {
    return dialogueRows(await complete(),{binding,epoch,roleHistory,topic})
  }
  // Main only. Returns the current holder's single reply to the request this
  // session last sent with exactly this body. Grants and parses nothing.
  async function proposal(body) {
    const want = proposed
    need(want && typeof body === 'string' && body === want.body)
    const messages = await complete()
    check()
    need(proposed === want)
    dialogueRows(messages,{binding,epoch,roleHistory,topic})
    return verifiedReply(messages,{request:want.request,body,binding,epoch})
  }
  async function recover() {
    await held()
    retry = undefined
    const saved = outbox.load(thread)
    const intent = unsettled ?? saved
    if (!intent) return {pending:false}
    unsettled = intent
    const item = await client.recover({key:intent.key})
    if (!item.found) {
      await held()
      need(outbox.load(thread)?.key === intent.key)
      retry = intent.key
      return {pending:true,draft:intent.body}
    }
    need(item.message.body === intent.body && item.message.kind === 'request')
    await held()
    if (outbox.load(thread)?.key === intent.key) outbox.settle(thread,intent)
    unsettled = undefined
    return {ok:true}
  }
  // Recovery must never release a newer send. Reject overlapping operations
  // rather than queueing a click that could belong to a different view.
  let writing = false
  const exclusive = action => async (...args) => {
    need(!writing)
    writing = true
    try { return await action(...args) } finally { writing = false }
  }
  return Object.freeze({send:exclusive(send),history,recover:exclusive(recover),
    proposal:exclusive(proposal),matches:id=>id===thread})
}

// Pure. Exactly one uncorrected owner request with this body and exactly one
// later uncorrected peer message replying to it, posted by this binding and
// epoch. Anything else linked to the request, or a duplicate ID, refuses.
function verifiedReply(messages,{request,body,binding,epoch}) {
  need(Array.isArray(messages) && typeof request === 'string' && typeof body === 'string' &&
    typeof binding === 'string' && Number.isSafeInteger(epoch) && epoch > 0)
  const ids = new Set()
  for (const m of messages) { need(m && typeof m.message === 'string' && !ids.has(m.message)); ids.add(m.message) }
  const asked = messages.filter(m => m.message === request)
  need(asked.length === 1)
  const q = asked[0]
  need(q.from === 'me' && q.kind === 'request' && q.body === body && q.corrects == null)
  const linked = messages.filter(m => m.replyTo === request)
  need(linked.length === 1)
  const r = linked[0]
  need(r.from === 'peer' && r.kind === 'message' && typeof r.body === 'string' && r.corrects == null &&
    Number.isSafeInteger(q.seq) && Number.isSafeInteger(r.seq) && r.seq > q.seq &&
    r.fromBinding === binding && r.fromEpoch === epoch)
  need(!messages.some(m => m.corrects === q.message || m.corrects === r.message))
  return Object.freeze({request:q.message,reply:r.message,body:r.body,binding,epoch})
}

// Project only after the complete read. Positions count both participants and
// span pages, so a correction never silently replaces the original text.
function dialogueRows(messages,{binding,epoch,roleHistory,topic}) {
  const seen = new Map()
  const rows = [], requests = new Map()
  const bindings = new Map([[epoch,binding]]), epochs = new Map([[binding,epoch]])
  for (const m of messages) {
    need(!seen.has(m.message))
    const row = {kind:m.from === 'me' ? 'you' : 'role',text:m.body,at:m.postedAt,topic}
    if (m.from === 'peer') {
      // Check the pair across page boundaries before attributing an answer.
      need(m.fromEpoch === epoch || (roleHistory && m.fromEpoch < epoch))
      need((bindings.get(m.fromEpoch) ?? m.fromBinding) === m.fromBinding &&
        (epochs.get(m.fromBinding) ?? m.fromEpoch) === m.fromEpoch)
      bindings.set(m.fromEpoch,m.fromBinding)
      epochs.set(m.fromBinding,m.fromEpoch)
      if (m.fromEpoch < epoch) row.previousSession = true
      // Resolve links across pages, using only this verified history.
      const request = requests.get(m.replyTo)
      if (request && m.seq > request.seq) request.row.delivery = row.previousSession ? 'previousReply' : 'replied'
    } else if (m.kind === 'request') {
      // Delivery is stamped with the first fetching binding. Read is
      // recorded for the role, with no claim about which session marked it.
      if (m.read) row.delivery = roleHistory ? 'roleRead' : 'read'
      else if (m.delivered && m.deliveredBinding === binding) row.delivery = 'delivered'
      else if (roleHistory && m.delivered && m.deliveredBinding) row.delivery = 'previousDelivery'
      else row.delivery = 'sent'
      requests.set(m.message,{row,seq:m.seq})
    }
    if (m.corrects != null) {
      const target = seen.get(m.corrects)
      need(target && target.row.kind === row.kind && target.seq < m.seq)
      target.row.corrected = true
      row.correctionOf = target.position
    }
    rows.push(row)
    seen.set(m.message,{row,position:rows.length,seq:m.seq})
  }
  return rows
}

module.exports = { voyageDialogue, dialogueRows, verifiedReply }
