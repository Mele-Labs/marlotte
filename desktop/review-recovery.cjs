'use strict'
// Main only. Reconcile a confirmed Engine message with the original role's
// durable outbox. This transport has no way to post or mark a message read.
const { join } = require('node:path')
const { readJson, writeJson } = require('./private-files.cjs')
const { createThreadClient } = require('./thread-delivery.cjs')
const need = ok => { if (!ok) throw Error('Review recovery unavailable') }

async function reconcile({ saved, access, hostDir, valid, message, request }) {
  const { ship, voyage, thread } = saved
  const reply = message.seq === 2
  const role = reply ? 'engineer' : 'first-mate'
  const peer = reply ? 'first-mate' : 'engineer'
  const pin = reply ? saved.recipient : saved.sender
  const other = reply ? saved.sender : saved.recipient
  const key = 'review-' + thread + (reply ? '-reply' : '-request')
  const file = join(hostDir, key + '.json')
  const row = { thread, key, message: message.message, seq: message.seq }
  need(valid() && /^th_[0-9A-HJKMNP-TV-Z]{26}$/.test(thread))
  let prior
  try { prior = readJson(file) } catch (e) { if (e.code !== 'ENOENT') throw e }
  if (prior !== undefined) {
    need(Object.keys(row).every(k => prior[k] === row[k]))
    if (prior.settled === true) return
  }
  const ep = await access(role).conversation(voyage, peer, thread)
  function check() {
    need(valid())
    const id = JSON.parse(ep.identity())
    need(id.ship === ship && id.voyage === voyage && id.thread === thread &&
      id.role.name === role && id.role.id === pin.id && id.peer === other.id &&
      id.binding === pin.binding && id.epoch === pin.epoch)
    return id
  }
  const client = createThreadClient({ ...check(), transport: async ({ op, input }) => {
    check()
    if (op === 'threads.list') return JSON.parse(await ep.listing())
    need(op === 'threads.read' && input.thread === thread && input.key === key)
    return JSON.parse(await ep.lookup(key))
  } })
  await client.attach()
  check()
  const pending = JSON.parse(await ep.pendingPosts())
  need(Array.isArray(pending) && pending.length <= 1)
  const intent = pending[0]
  // An empty outbox is expected only if we crashed after acknowledgment.
  need(intent ? intent.thread === thread && intent.key === key && intent.body === message.body &&
    intent.kind === message.kind && intent.replyTo === message.replyTo : pending.length === 0 && prior)
  const result = await client.recover({ key })
  check()
  const m = result.message
  need(result.found && m.message === row.message && m.seq === (reply ? 2 : 1) &&
    m.fromBinding === pin.binding && m.fromEpoch === pin.epoch && m.body === message.body &&
    m.kind === (reply ? 'message' : 'request') && m.replyTo === (reply ? request.message : null) &&
    !m.corrects && !m.refs.length)
  if (intent) {
    writeJson(file, row)
    check()
    await ep.acknowledgePost(JSON.stringify(intent))
    check()
  }
  writeJson(file, { ...row, settled: true })
}
module.exports = { reconcile }
