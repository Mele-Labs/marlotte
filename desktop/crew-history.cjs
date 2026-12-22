'use strict'
// Crew messages the Engine still holds after the desktop restarts. Main only.
// The saved reminder names one thread, one Ship and both original holders. It
// is a pointer, never a copy of the text. Nothing here posts, acknowledges,
// clears a reminder or shows a dialog.
//
// A read is not free: the Engine marks the messages delivered to the reading
// role, once. So read() runs only when the owner asks, as Review request does.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')
const { readJson } = require('./private-files.cjs')
const { createThreadClient, compareLink } = require('./thread-delivery.cjs')
const need = ok => { if (!ok) throw Error('Review unavailable') }
const sender = 'first-mate', recipient = 'engineer'
const token = (prefix, value) => typeof value === 'string' &&
  new RegExp('^' + prefix + '_[0-9A-HJKMNP-TV-Z]{26}$').test(value)
const nameOf = voyage => 'review-v1-' + createHash('sha256').update(voyage).digest('hex')

// The saved reminder in `file`, or undefined when there is none.
function load(file, ship) {
  let st
  try { st = fs.lstatSync(file) } catch (e) { if (e.code === 'ENOENT') return; throw e }
  need(st.isFile() && st.size <= 2048 && (st.mode & 0o7777) === 0o600)
  const row = readJson(file)
  need(row.version === 1 || (row.version === 2 && ['direct','broker'].includes(row.mode)))
  need(row.ship === ship && typeof row.voyage === 'string' && token('th',row.thread))
  for (const pin of [row.sender, row.recipient]) {
    need(token('cr',pin.id) && token('bd',pin.binding) && Number.isSafeInteger(pin.epoch) && pin.epoch > 0)
  }
  return row
}

// The request, and whatever follows it, read as the holder that sent it.
// Pass `reply` through linked() before relying on it.
async function exchange({ ship, saved, threads, valid }) {
  const { voyage, thread } = saved
  const endpoint = await threads(sender).conversation(voyage, recipient, thread)
  const route = JSON.parse(endpoint.identity())
  need(route.ship === ship && route.voyage === voyage && route.thread === thread &&
    route.role.name === sender && route.role.id === saved.sender.id && route.peer === saved.recipient.id &&
    route.binding === saved.sender.binding && route.epoch === saved.sender.epoch)
  const client = createThreadClient({ ...route, transport: async ({ op }) => {
    need(valid())
    if (op === 'threads.list') return JSON.parse(await endpoint.listing())
    need(op === 'threads.read')
    return JSON.parse(await endpoint.readPage('0', 3))
  } })
  await client.attach()
  const page = await client.read({ limit: 3 })
  const [request, reply] = page.messages
  need(!page.nextAfter && page.messages.length <= 2)
  if (request) need(request.seq === 1 && request.from === 'me' && request.kind === 'request' &&
    !request.replyTo && !request.corrects && request.fromBinding === saved.sender.binding &&
    request.fromEpoch === saved.sender.epoch)
  return { request, reply }
}

function linked(saved, request, reply) {
  const match = compareLink({ request, reply, sender: saved.sender, recipient: saved.recipient })
  return reply.seq === 2 && !reply.corrects && reply.kind === 'message' && match.linked &&
    match.requestPostedBy === 'match' && match.requestDeliveredTo === 'match' && match.replyPostedBy === 'match'
}

// A single explicit recheck of an already displayed request. Stop the
// native stream as soon as catch-up ends. Never leave a background listener.
async function catchUp({ saved, threads, valid, signal }) {
  const { createThreadViewer } = require('./thread-viewer.cjs')
  const { nativeThreadSession } = require('./native-thread-session.cjs')
  const { promise, resolve, reject } = Promise.withResolvers()
  const viewer = createThreadViewer({ changed(view) {
    if (view.reason || view.state === 'disconnected') return cancel()
    if (view.state === 'live') resolve(view.snapshot.messages)
  } })
  function cancel() {
    viewer.close()
    reject(Error('Review unavailable'))
  }
  const current = () => need(!signal.aborted && valid())
  current()
  signal.addEventListener('abort', cancel, {once:true})
  try {
    const endpoint = await Promise.race([threads(sender).conversation(saved.voyage, recipient, saved.thread), promise])
    current()
    const route = JSON.parse(endpoint.identity())
    need(route.ship === saved.ship && route.voyage === saved.voyage && route.thread === saved.thread &&
      route.role.name === sender && route.role.id === saved.sender.id && route.peer === saved.recipient.id &&
      route.binding === saved.sender.binding && route.epoch === saved.sender.epoch)
    const native = nativeThreadSession(endpoint)
    viewer.open({ route, session: {
      subscribe(...args) { current(); return native.subscribe(...args) },
      async call(request) {
        current()
        if (request.op === 'threads.read') {
          need(!request.input.after)
          request = {...request,input:{...request.input,limit:3}}
        }
        const reply = await native.call(request)
        current()
        if (request.op === 'threads.read') need(!reply.result?.next_after && reply.result?.messages?.length <= 2)
        return reply
      },
    } })
    const rows = await promise
    current()
    const [request,reply] = rows
    need(rows.length <= 2 && request?.seq === 1 && request.kind === 'request' && request.from === 'me' &&
      !request.replyTo && !request.corrects && request.fromBinding === saved.sender.binding &&
      request.fromEpoch === saved.sender.epoch)
    return {request,reply}
  } finally {
    signal.removeEventListener('abort',cancel)
    viewer.close()
  }
}

function crewHistory({ ship, hostDir, check, threads }) {
  return Object.freeze({
    // Local pointers only. This never reaches the Engine.
    saved() {
      check()
      const rows = []
      let unreadable = 0
      for (const name of fs.readdirSync(hostDir).filter(x => /^review-v1-[0-9a-f]{64}$/.test(x)).sort()) {
        try {
          const row = load(join(hostDir, name), ship)
          if (!row) continue
          need(nameOf(row.voyage) === name)
          rows.push(row)
        } catch { unreadable++ }
      }
      return { rows, unreadable }
    },
    // The reminder must still be there, unchanged, before each call to the
    // Engine and again before its text is returned.
    async read(saved, valid, signal) {
      const still = () => {
        check()
        need(valid() && isDeepStrictEqual(load(join(hostDir, nameOf(saved.voyage)), ship), saved))
        return true
      }
      still()
      const { request, reply } = signal
        ? await catchUp({ saved, threads, valid: still, signal })
        : await exchange({ ship, saved, threads, valid: still })
      need(request && (!reply || linked(saved, request, reply)))
      still()
      if (saved.mode==='broker' || saved.version===1) {
        const {verifySettled}=require('./review-recovery.cjs')
        verifySettled(hostDir,saved.thread,request)
        if(reply)verifySettled(hostDir,saved.thread,reply)
        still()
      }
      const message = m => ({ text: m.body, at: m.postedAt })
      return { request: message(request), ...(reply ? { reply: message(reply) } : {}) }
    },
  })
}

module.exports = { crewHistory, exchange, linked, load, nameOf }
