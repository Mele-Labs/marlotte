'use strict'

// Main only, local pilot. Trusted main supplies the target and pins the draft
// to a work revision. No renderer selection of a thread, operation or key.
// The Engine addresses roles, so a successor can read the history. Do not
// enable for live use until this is visible and the send boundary is reviewed.
const { ownerThreadClient, ownerResult } = require('./thread-delivery.cjs')
const need = ok => { if (!ok) throw Error('Voyage conversation unavailable') }

async function voyageDialogue({ ship, voyage, name, peer, binding, epoch, conversation, workKey,
  openKey, transport, current }) {
  need([ship, voyage, name].every(x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(x)))
  need(typeof openKey === 'string' && /^[!-~]{1,128}$/.test(openKey))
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
  async function held() {
    const op = 'crew.roles'
    const roster = ownerResult(null, await call({op,v:1,input:{scope:{ship}}}), op)
    const matches = roster.roles.filter(r => r.ship === ship && r.name === name)
    const seat = matches[0]
    need(matches.length === 1 && seat.role.id === peer && seat.holder?.binding === binding && seat.holder.epoch === epoch)
  }
  await held()
  const op = 'threads.open'
  const opened = ownerResult(null, await call({op,v:1,idempotency_key:openKey,
    input:{scope,with:[{ship,role:name}],subject:'Voyage conversation'}}), op)
  const client = ownerThreadClient({ ...scope, peer, thread:opened.thread, transport:call })
  await client.attach()
  let pending
  const topic = Object.freeze({workKey,conversation})
  async function send(request, key) {
    need(!pending && request.action === 'send' && request.role === name && request.conversation === conversation &&
      request.workKey === workKey && !request.local && typeof request.text === 'string')
    const body = request.text
    pending = {key, body}
    try {
      await held()
      await client.post({key,body,kind:'request'})
      pending = undefined
      return {ok:true}
    } catch (err) {
      if (err.outcome === 'unknown') return {refused:'unknown'}
      pending = undefined
      throw err
    }
  }
  async function history() {
    await held()
    const rows = []
    let after
    do {
      const page = await client.read({after})
      for (const m of page.messages) {
        if (m.from === 'peer') need(m.fromBinding === binding && m.fromEpoch === epoch)
        rows.push({kind:m.from === 'me' ? 'you' : 'role',text:m.body,at:m.postedAt,topic})
      }
      after = page.nextAfter
    } while (after !== null)
    await held()
    return rows
  }
  async function recover(key, text) {
    need(!pending || (pending.key === key && pending.body === text))
    await held()
    const item = await client.recover({key})
    need(item.found && item.message.body === text && item.message.kind === 'request')
    pending = undefined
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
  return Object.freeze({send:exclusive(send),history,recover:exclusive(recover)})
}

module.exports = { voyageDialogue }
