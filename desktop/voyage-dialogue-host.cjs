'use strict'

// Staged main only. The same crew-read and crew-act requests as the hosted
// composer. No launching, permission decisions, owner credentials or paths
// cross this boundary. Only main can select the assignment and work revision.
const { voyageDialogue } = require('./voyage-dialogue.cjs')
const unavailable = () => ({state:'unavailable',roles:[]})

async function serveDialogue({ target, handle, pinMessage, accepts, changed }) {
  target = Object.freeze({...target})
  const {name,workKey,conversation,voyage} = target
  let closed = false, busy = false, dirty = false, view = unavailable()
  let sending

  const pin = await pinMessage(workKey)
  const current = () => !closed && pin?.() === true && target.current() === true &&
    (!sending || (accepts(sending.sender) && sending.fresh() === true))
  if (!current()) throw Error('Work unavailable')
  const chat = await voyageDialogue({...target,current})
  const read = async () => {
    const state = await chat.recover()
    const thread = await chat.history()
    if (!current()) return
    view = {state:'ready',roles:[{
      name,title:target.title,assignment:{harness:'Fixture',label:'Test'},conversation,
      status:'idle',offline:true,running:false,messagingOnly:true,holding:target.since,thread,
      ...(state.pending ? {recoveredDraft:{voyage,workKey,conversation,text:state.draft}} : {})
    }]}
  }
  // A wake received during a send or a read gets a final reconciliation.
  // The wake never supplies message text, authority or a target.
  async function refresh() {
    if (!current()) return
    dirty = true
    if (busy) return
    busy = true
    try {
      do {
        dirty = false
        try { await read() } catch { view = unavailable() }
      } while (dirty && current())
    } finally { busy = false }
    if (current()) changed()
  }
  await read()
  handle('crew-read',sender => accepts(sender) && current() ? structuredClone(view) : unavailable())
  handle('crew-act',async (sender,request) => {
    if (busy || !accepts(sender) || !current() || !request || request.action !== 'send' ||
        request.workKey !== workKey || request.role !== name || request.conversation !== conversation ||
        Object.keys(request).sort().join(' ') !== 'action conversation role text workKey' ||
        typeof request.text !== 'string' || !request.text.trim() || !request.text.isWellFormed() ||
        request.text.includes('\0') || Buffer.byteLength(request.text) > 4096) return false
    const draft = {...request}
    busy = true
    try {
      const fresh = await pinMessage(workKey)
      if (!fresh?.() || !accepts(sender) || !current()) return {refused:'work'}
      sending = {sender,fresh}
      const outcome = await chat.send(draft)
      if (outcome.ok) {
        try { await read() } catch { view = unavailable() }
        if (current()) changed()
      }
      if (outcome.refused === 'recipient_changed') closed = true
      return outcome
    } finally {
      busy = false
      sending = undefined
      if (dirty) await refresh()
    }
  })
  return {
    close() { closed = true; view = unavailable() },
    refresh
  }
}

module.exports = { serveDialogue }
