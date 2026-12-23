'use strict'

// Staged main only. The same crew-read and crew-act requests as the hosted
// composer. No launching, permission decisions, owner credentials or paths
// cross this boundary. Only main can select the assignment and work revision.
const { voyageDialogue } = require('./voyage-dialogue.cjs')
const unavailable = () => ({state:'unavailable',roles:[]})

function inboxView(target,thread,state) {
  const {name,workKey,conversation,voyage}=target
  return {state:'ready',roles:[{
      name,title:target.title,conversation,
      ...(target.enrolled===true ? {enrolledInbox:true} : {assignment:{harness:'Fixture',label:'Test'}}),
      status:'idle',offline:target.enrolled!==true,running:false,messagingOnly:true,holding:target.since,thread,
      messageScope:{voyage,workKey},
      ...(state.pending ? {recoveredDraft:{voyage,workKey,conversation,text:state.draft}} : {})
    }]}
}

async function serveDialogue({ target, handle, pinDialogue, accepts, changed, subscribe, window }) {
  target = Object.freeze({...target,storage:Object.freeze({...target.storage})})
  const {name,workKey,conversation,voyage} = target
  let closed = false, busy = false, dirty = false, view = unavailable()
  let sending, uncertain, connected = true, generation = 0

  const scope = Object.freeze({ship:target.ship,home:target.storage.home,crewStorageId:target.storage.crewStorageId,voyage,workKey})
  const pin = await pinDialogue(scope)
  const assigned = () => !closed && pin?.() === true && target.current() === true
  const current = () => assigned() &&
    (!sending || (connected && sending.generation === generation && accepts(sending.sender) && sending.fresh() === true))
  if (!current()) throw Error('Work unavailable')
  const chat = await voyageDialogue({...target,current})
  const read = async () => {
    const started = generation
    const state = await chat.recover()
    // A passive read can settle the outbox before the renderer learns
    // that its send succeeded. Keep that result for its explicit retry.
    if (uncertain && state.ok) uncertain.confirmed = true
    const thread = await chat.history()
    if (!current() || !connected || generation !== started) return
    view = inboxView(target,thread,state)
  }
  // A wake received during a send or a read gets a final reconciliation.
  // The wake never supplies message text, authority or a target.
  async function refresh() {
    if (!connected || !current()) return
    dirty = true
    if (busy) return
    busy = true
    try {
      do {
        dirty = false
        try { await read() } catch { view = unavailable() }
      } while (dirty && connected && current())
    } finally { busy = false }
    if (current()) changed()
  }
  // Subscribe before the first read to close the startup gap. An event
  // received during that read requests another reconciliation.
  busy = true
  // An interrupted stream can miss a hint. Only a fresh verified history
  // after reconnect may make the conversation available again.
  const unsubscribe = subscribe?.(id => {
    if (chat.matches(id) && current()) void refresh()
  }, online => {
    if (closed) return
    generation++
    connected = online === true
    view = unavailable()
    if (connected && busy) dirty = true
    else if (connected) void refresh()
    else changed()
  })
  // A dropped notification need not disconnect the stream. Reconcile on
  // return to the window without polling while it sits in the background.
  const onFocus = () => { void refresh() }
  window?.on('focus',onFocus)
  // An accepted send still in flight, including its uncertain outbox
  // handling. It never rejects. Nothing inside the send awaits it, so a
  // close from within crew-act cannot wait on itself.
  let acting
  const drain = () => acting ?? Promise.resolve()
  // Invalidation is synchronous: sends, reads, the subscription and focus
  // stop in this turn. The promise only waits for an accepted send to unwind.
  function close() {
    if (!closed) {
      closed = true
      view = unavailable()
      window?.off('focus',onFocus)
      unsubscribe?.()
    }
    return drain()
  }
  try { if (connected) await read() } catch (error) { close(); throw error }
  finally { busy = false }
  if (dirty) await refresh()
  handle('crew-read',sender => {
    if (!accepts(sender) || !assigned()) return unavailable()
    if (!connected) return {state:'unreachable',roles:[]}
    return current() ? structuredClone(view) : unavailable()
  })
  handle('crew-act',async (sender,request) => {
    if (busy || !connected || view.state !== 'ready' || !accepts(sender) || !current() || !request || request.action !== 'send' ||
        request.workKey !== workKey || request.role !== name || request.conversation !== conversation ||
        Object.keys(request).sort().join(' ') !== 'action conversation role text workKey' ||
        typeof request.text !== 'string' || !request.text.trim() || !request.text.isWellFormed() ||
        request.text.includes('\0') || Buffer.byteLength(request.text) > 4096) return false
    // act() sets busy before its first await, so at most one is accepted.
    const accepted = act(sender,request)
    const drained = accepted.then(()=>{},()=>{})
    acting = drained
    void drained.then(()=>{ if (acting === drained) acting = undefined })
    return accepted
  })
  async function act(sender,request) {
    const started = generation
    const draft = {...request}
    let outcome, pending
    busy = true
    try {
      const fresh = await pinDialogue(scope)
      if (!fresh?.() || !connected || started !== generation || !accepts(sender) || !current()) return {refused:'work'}
      sending = {sender,fresh,generation:started}
      if (uncertain) {
        if (!uncertain.confirmed) {
          try {
            const state = await chat.recover()
            if (state.ok) uncertain.confirmed = true
            else if (!state.pending || state.draft !== draft.text) return {refused:'unknown'}
          } catch { return {refused:'unknown'} }
        }
        if (!current()) return {refused:'unknown'}
        if (uncertain.confirmed && uncertain.text === draft.text) outcome = {ok:true}
        uncertain = undefined
      }
      outcome ??= await chat.send(draft)
      // The post may have committed before the reply was lost. Only an
      // exact outbox match can turn uncertainty into success. Never repost.
      if (outcome.refused === 'unknown' && current()) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const result = await chat.recover()
            if (result.ok && current()) outcome = {ok:true}
          } catch { /* Keep the explicit unknown outcome and saved draft. */ }
          // Honor one queued wake before telling the renderer the outcome.
          if (outcome.ok || !dirty || !current()) break
        }
      }
      if (outcome.refused === 'unknown') pending = uncertain = {text:draft.text,confirmed:false}
      if (outcome.ok) {
        try { await read() } catch { view = unavailable() }
        if (current()) changed()
      }
      // Not awaited: the drain it returns includes this send.
      if (outcome.refused === 'recipient_changed') void close()
    } finally {
      busy = false
      sending = undefined
      if (dirty) await refresh()
    }
    // The connection may already have returned while the original call
    // was unwinding. Only the verified lookup for this exact attempt counts.
    if (pending?.confirmed && pending === uncertain && connected && current() && accepts(sender)) {
      uncertain = undefined
      return {ok:true}
    }
    return outcome
  }
  // The closing.cjs crew shape for a messaging-only rehearsal. No hosted
  // process runs here, so nothing is busy and quit stops what close does.
  return {
    close,
    // Trusted main only. The renderer cannot select a message or a reply.
    async proposal(body) {
      const started=generation
      const valid=()=>connected && started===generation && current() && view.state==='ready'
      if (!valid() || busy) throw Error('Conversation unavailable')
      busy=true
      try {
        const fresh=await pinDialogue(scope)
        if (!fresh?.() || !valid()) throw Error('Work changed')
        const item=await chat.proposal(body)
        if (!fresh() || !valid() || dirty) throw Error('Conversation changed')
        return item
      } finally {
        busy=false
        if (dirty) await refresh()
      }
    },
    quit: close,
    busy: () => [],
    refresh
  }
}

module.exports = { serveDialogue, inboxView }
