'use strict'
// Main only. The caller supplies a trusted, already enrolled native service.
// crew-host owns process events. Only a native owner gesture calls review.
// Never pass the native session or its ticket to a renderer.
const { presenter } = require('./hosted-prompt.cjs')
const need = ok => { if (!ok) throw Error('Hosting unavailable') }
const id = (value, prefix) => typeof value === 'string' && value.startsWith(prefix) && /^[A-Za-z0-9_-]{1,64}$/.test(value.slice(prefix.length))

// One launch is readied at a time. Each takes the one lock an Engine's folder has for launches, whichever Ship they are for
// (crates/marlotte-approvals pending.rs), and a second is refused at once, as when two roles start as the app opens.
let line = Promise.resolve()
const inTurn = fn => { const mine = line.then(fn); line = mine.catch(() => {}); return mine }

// `agreed(role, facts)` says whether the owner has already agreed to exactly these facts, for a session
// of their own (own-role.cjs). Without it every binding is shown and answered here.
// `unusual(role, facts)` is what they are asked when they haven't. With `recovers`, a
// launch whose end the Engine didn't record is settled by `beforeResume`, as after a restart, at the next one.
function nativeHosting({ ship, native, show, onInvalidate, beforeResume, beforeClaim, agreed, unusual, recovers }) {
  need(typeof ship === 'string' && ship && typeof native?.prepare === 'function')
  const sessions = new Map()
  const used = new WeakSet()
  // Electron may leave a sheet pending after abort. Release the presenter
  // while still awaiting any native decision already submitted by the owner.
  const display = show ?? ((win, options) => require('electron').dialog.showMessageBox(win, options))
  const dialog = presenter({ async show(win, options) {
    const { signal } = options
    const cancelled = Promise.withResolvers()
    const abort = () => cancelled.resolve({ response: 0 })
    signal.addEventListener('abort', abort, { once: true })
    try { return await Promise.race([cancelled.promise, display(win, options)]) }
    finally { signal.removeEventListener('abort', abort) }
  } })
  let current, stopped = false

  async function prepare(input) {
    const { role, provider, harness, label, resume, move, saved, off } = input
    need(!stopped && input.ship === ship && (!sessions.has(role) || (recovers && sessions.get(role).unsettled)))
    need(typeof role === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(role))
    need([provider, harness, label].every(v => typeof v === 'string' && v.length))
    need(typeof resume === 'boolean' && typeof move === 'boolean')
    const restoring = resume && !move
    need(restoring ? saved?.ship === ship && saved.role === role && saved.holder : saved === undefined)
    const state = { role, provider, harness, label, restoring, active: false, invalid: false }
    sessions.set(role, state)
    let session
    try {
      if (restoring && beforeResume) {
        const outcome = await beforeResume(saved, input.explicitResume === true)
        need(!stopped && !state.invalid)
        if (outcome === false || outcome === 'checked-only') {
          sessions.delete(role)
          return { refused: outcome === false ? 'may-still-run' : 'provider-blocked' }
        }
      }
      beforeClaim?.()
      session = await inTurn(() => { need(!stopped && !off?.()); return native.prepare({ ship, role, provider, harness, label, ...(restoring ? { saved } : {}) }) })
      need(session && !used.has(session))
      used.add(session)
      state.session = session
      const identity = session.identity()
      need(identity.ship === ship && identity.role === role && id(identity.claim, 'cl_') && id(identity.request, 'rq_'))
      need(['recordProcess', 'activate', 'invalidate', 'finish'].every(name => typeof session[name] === 'function'))
      if (restoring) {
        need(saved.claim === identity.claim && saved.request === identity.request)
        need(id(identity.holder?.binding, 'bd_') && identity.holder.binding === saved.holder.binding &&
          Number.isSafeInteger(identity.holder.epoch) && identity.holder.epoch > 0 && identity.holder.epoch === saved.holder.epoch)
      } else need(!identity.holder && typeof session.present === 'function')
      need(!stopped)
      const { claim, request } = identity
      return Object.freeze({
        ship, role, claim, request,
        ...(restoring ? { expectedBinding: { binding: identity.holder.binding, epoch: identity.holder.epoch } } : {}),
        async recordProcess(pid) {
          need(!state.submitted && !state.ending && (pid === null || (Number.isSafeInteger(pid) && pid > 1 && pid <= 0x7fffffff)))
          state.submitted = true
          need(await session.recordProcess(pid) === true)
          state.spawned = pid !== null
          return true
        },
        activate() {
          need(!stopped && !state.invalid && state.spawned && !state.active)
          need(session.activate() === true)
          state.active = true
          return true
        },
        // Only the supervisor supplies the holder after its authenticated roster read.
        verified(holder) {
          need(state.active && !state.invalid && !stopped && id(holder.binding, 'bd_'))
          need(Number.isSafeInteger(holder.epoch) && holder.epoch > 0 && typeof holder.since === 'string' && holder.since)
          const keys = ['provider','harness','label']
          need(keys.every(k => holder[k] === state[k]))
          const pinned = state.pin ?? identity.holder
          if (pinned) need([...keys,'since','binding','epoch'].every(k => holder[k] === pinned[k]))
          state.pin = state.holder = Object.freeze({ ...holder })
        },
        unverified() {
          if (!state.holder) return true
          state.holder = undefined
          try { need(session.revokeThreads() === true) }
          finally { onInvalidate?.(role, 'unverified') }
          return true
        },
        invalidate() { return invalidate(state) },
        async finish() {
          need(state.invalidated && !state.ending)
          state.ending = true
          await state.review
          let result
          try {
            result = await session.finish()
            need(result?.claim === claim && result.request === request && id(result.receipt, 'rc_') &&
              ['allowed','withdrawn','expired','declined','superseded'].includes(result.state))
          } catch (error) { state.unsettled = true; throw error }
          sessions.delete(role)
          return { claim, request, state: result.state, receipt: result.receipt }
        },
      })
    } catch {
      // No handle reached the host, so it could not have spawned this generation.
      if (state.session) {
        try {
          need(session.invalidate() === true)
          need(await session.recordProcess(null) === true)
          await session.finish()
        } catch { /* Native recovery retains uncertain reservations. */ }
      }
      sessions.delete(role)
      throw Error('Hosting unavailable')
    }
  }

  function invalidate(state) {
    if (state.invalid) return state.invalidated === true
    state.invalid = true
    try { state.invalidated = state.session.invalidate() === true }
    finally { if (current === state) dialog.cancel(); onInvalidate?.(state.role) }
    return state.invalidated
  }

  async function ask(state, win) {
    let ticket, submitted = false, stale = false
    const wc = win.webContents
    const cancel = () => { stale = true; dialog.cancel() }
    const closing = () => { stale = true } // The presenter owns native sheet dismissal on window close.
    const expired = () => stale || state.invalid || stopped || win.isDestroyed() || wc.isDestroyed() || win.webContents !== wc
    const events = [[win,'close',closing],[win,'closed',closing],[wc,'destroyed',cancel],[wc,'render-process-gone',cancel],[wc,'did-start-navigation',cancel]]
    try {
      for (const [source,name,listener] of events) source.once(name,listener)
      await Promise.resolve() // Arm window guards before yielding to the caller.
      if (expired()) return 'cancelled'
      ticket = await state.session.present()
      if (expired()) return 'cancelled'
      const facts = JSON.parse(ticket.display())
      need(facts.ship === ship && facts.preview?.name === state.role &&
        ['provider','harness','label'].every(k => facts.labels?.[k] === state[k]))
      const finish = answer => {
        submitted = true
        return ticket.answer(expired() ? 'cancel' : answer)
      }
      const result = agreed?.(state.role, facts) === true ? { answer: 'bind', outcome: await finish('bind') }
        : await dialog.ask(win, { facts, finish, words: unusual?.(state.role, facts) })
      if (result.answer === 'cancel') return 'cancelled'
      if (result.error) return 'refresh'
      if (result.answer === 'bind' && result.outcome === 'Allowed') return 'allowed'
      if (result.answer === 'decline' && result.outcome === 'Declined') return 'declined'
      return 'refresh'
    } catch { return submitted ? 'refresh' : 'unavailable' }
    finally {
      for (const [source,name,listener] of events) source.off(name,listener)
      if (ticket && !submitted) { try { await ticket.answer('cancel') } catch {} }
    }
  }

  function review(role, win) {
    const state = sessions.get(role)
    if (stopped || !state?.active || state.restoring || state.invalid || !win?.webContents) return Promise.resolve('unavailable')
    if (current) return Promise.resolve('busy')
    current = state
    state.review = ask(state,win).finally(() => { current = undefined })
    return state.review
  }

  function stop() {
    stopped = true
    for (const state of sessions.values()) {
      if (state.session) { try { invalidate(state) } catch {} }
    }
    dialog.stop()
  }
  function threads(role) {
    const state = sessions.get(role)
    need(!stopped && state?.active && !state.invalid && state.holder)
    return state.session.threads(state.holder)
  }
  return Object.freeze({ prepare, review, stop, threads })
}

module.exports = { nativeHosting }
