'use strict'
// Only trusted main can supply the enrolled service before startup.
// No discovery from argv, environment, build metadata, files or IPC.
let supplied, started = false
function supply(bootstrap) {
  if (started || supplied || !bootstrap) throw Error('Crew service unavailable')
  // Bind the same package object main will consume. A supplied build can
  // never fall through to an unverified journal if its crew section is lost.
  const pkg = require('./package.json')
  const journal = pkg.buildPlan?.journal
  if (!journal?.crew) throw Error('Crew journal unavailable')
  for (const item of [journal.crew, journal, pkg.buildPlan, pkg]) Object.freeze(item)
  supplied = require('./crew-startup.cjs').handoff(bootstrap)
}

function connect(journal, native, show = (win, options) => require('electron').dialog.showMessageBox(win, options), integrity) {
  const cfg = { ...journal.crew, home: journal.home, repo: journal.repo, state: journal.state }
  const { ship, home, hostDir, repo, worktrees } = cfg
  function check() {
    if (integrity) integrity.checkPlan()
    else require('./crew-state.cjs').verify(cfg)
    if (native.matches(ship, home, hostDir, repo, worktrees) !== true) throw Error('Crew scope changed')
  }
  check()
  // A crew action can have multiple sheets and a pending write between
  // them. Only a sheet still on screen should receive a close request.
  async function sheet(win, options) {
    const { signal } = options
    if (!signal) return show(win, options)
    signal.throwIfAborted()
    const active = new AbortController()
    const close = () => active.abort()
    signal.addEventListener('abort', close, { once: true })
    try { return await show(win, { ...options, signal: active.signal }) }
    finally { signal.removeEventListener('abort', close) }
  }
  async function display(win, options) {
    check()
    const result = await sheet(win, options)
    check()
    return result
  }
  // Drain only submitted mutations. Never wait on an unanswered sheet.
  const pending = new Set()
  async function submit(write) {
    if (stopped) throw Error('Crew service stopped')
    check()
    const operation = Promise.resolve(write())
    pending.add(operation)
    try { return await operation } finally { pending.delete(operation) }
  }
  const roles = require('./role-registration.cjs').registration({
    firstMate: () => native.firstMate(), engineer: () => native.engineer(),
    cancel: id => native.cancel(id), register: id => submit(() => native.register(id)),
  }, ship, display)
  const openings = new Map()
  let exchange
  function onInvalidate(role, reason) {
    if (reason === 'unverified') offline?.retire()
    else offline?.invalidate(role)
    exchange?.invalidate(role)
    for (const [session, name] of openings) if (role === name) session.stop()
  }
  // Explicit Resume only. A free file lock cannot prove the group exited.
  // Keep the same publication locked through both independent exit checks.
  async function beforeResume(saved, explicit) {
    check()
    const probe = native.interrupted(saved)
    if (probe != null) {
      try {
        if (!explicit) return false
        const group = probe.group
        if (!Number.isSafeInteger(group) || group < 2 || group > 0x7fffffff) throw Error('Invalid process group')
        let gone = false
        try { process.kill(-group, 0) } catch (e) { gone = e.code === 'ESRCH' }
        if (!gone) return false
        const receipt = await submit(() => probe.confirmExit())
        if (typeof receipt !== 'string' || !/^rc_[A-Za-z0-9_-]+$/.test(receipt)) throw Error('Unknown outcome')
      } finally { probe.cancel() }
    }
    check()
    if (explicit && !offline && !talk) return 'checked-only'
  }
  // Pinned by the packager with the rest of this journal: the owner can talk with a role on their own
  // agent login. Everything else that starts a session stays as closed as it is without it.
  const talk = !!integrity && cfg.talk !== undefined
  let added = ''
  const offline = integrity?.offlineReview === true && !talk
    ? require('./review-broker.cjs').offlineReviews({ ship, hostDir, mode: 'turns', access(name) { check(); return hosting.threads(name) } })
    : undefined
  const hosting = require('./native-hosting.cjs').nativeHosting({ ship, native, onInvalidate,
    show: !talk ? display : (win, options) => display(win, { ...options, detail: added + 'It will answer you ' +
      (cfg.talk === 'sample' ? 'as a stand-in, with no live agent' : 'on your own Claude login') + '. It can only talk: it has no tools and can’t see your project.\n\n' + options.detail }), beforeResume,
    // Reconcile a confirmed exit on explicit Resume before gating a new claim.
    beforeClaim() {
      check()
      if (!offline && !talk) throw Error('Provider work is unavailable')
    },
  })
  let registry
  function reserve() {
    check()
    if (!registry) {
      if (native.reserveOpenings() !== true) throw Error('Opening unavailable')
      const store = require('./opening-store.cjs').openingStore(cfg)
      registry = require('./thread-opening.cjs').createThreadOpenings({ store })
    }
  }
  function opening(pair) {
    const threads = hosting.threads(pair.role.name)
    reserve()
    const session = registry.session({ threads, pair })
    openings.set(session, pair.role.name)
    session.closed.then(() => openings.delete(session))
    return session
  }
  let busy, stopped = false, abort
  async function results(win, valid) {
    const decisions = await native.pendingDecisions()
    if (!decisions.length && valid()) {
      await display(win, { message: 'No outstanding role decisions for ' + ship, buttons: ['OK'], signal: abort.signal })
    }
    for (const ticket of decisions) {
      if (!valid()) return
      const { request, state, receipt } = ticket.display()
      const known = ['Allowed','Declined','Expired','Withdrawn','Superseded'].includes(state)
      if (!/^rq_[A-Za-z0-9_-]+$/.test(request) || (known && !/^rc_[A-Za-z0-9_-]+$/.test(receipt))) throw Error('Invalid decision')
      const answer = await display(win, {
        message: 'Role decision for ' + ship,
        detail: (known ? state + '\nReceipt ' + receipt : 'Outcome unknown. Check again later.') + '\nRequest ' + request,
        buttons: known ? ['Keep for later', 'Acknowledge'] : ['Close'], defaultId: 0, cancelId: 0, signal: abort.signal,
      })
      if (known && answer?.response === 1 && valid()) {
        check()
        await submit(() => ticket.acknowledge())
      }
    }
  }
  async function run(win, action) {
    if (busy || stopped || !win || win.isDestroyed() || win.webContents.isDestroyed()) return
    const wc = win.webContents
    busy = true
    const controller = abort = new AbortController()
    const cancel = () => controller.abort()
    const events = [[win,'close'],[win,'closed'],[wc,'destroyed'],[wc,'did-start-navigation'],[wc,'render-process-gone']]
    const valid = () => !stopped && !controller.signal.aborted && !win.isDestroyed() && win.webContents === wc && !wc.isDestroyed()
    for (const [src,event] of events) src.once(event,cancel)
    // On lost enrollment, only fixed local guidance is safe to show.
    let fallback = action === connections ? 'Crew connections unavailable. Reopen to check again.'
      : 'Crew action unavailable. Check role decisions before trying again.'
    try {
      check()
      if (!action) return await results(win, valid)
      const status = await action(win, valid, controller.signal)
      if (!valid() || ['dismissed','cancelled'].includes(status)) return
      if (['released','unknownRelease'].includes(status))
        fallback = 'Release unconfirmed. Restore access and reopen the release sheet to check the current holder.'
      const message = {
        released: 'The reviewed session no longer holds this role.',
        vacant: 'No session holds this role.', missingRole: 'This role has not been added to the Ship.',
        changedHolder: 'The appointment changed. Review the current holder again.',
        unknownRelease: 'Release unconfirmed. Reopen the release sheet to check the current holder.',
        noVoyage: 'Select an open Voyage before requesting a review.',
        registered: 'Role added', existing: 'Role already exists', allowed: 'Role binding approved',
        declined: 'Role binding declined', refresh: 'Outcome uncertain. Check role decisions before trying again.' }[status]
      await display(win, { message: message || 'Crew action unavailable', buttons: ['OK'], signal: controller.signal })
    } catch {
      if (valid()) {
        try { await sheet(win, { message: fallback, buttons: ['OK'], signal: controller.signal }) } catch {}
      }
    } finally {
      for (const [src,event] of events) src.off(event,cancel)
      abort = undefined
      busy = false
    }
  }
  async function connections(win, valid, signal) {
    const snapshot = await native.messagingConnections()
    if (!valid()) return 'dismissed'
    const states = {
      missing: 'Role not added',
      vacant: 'No session assigned',
      held: 'Session assigned',
      multiple: 'Several sessions are requesting access',
      unverified: 'Session request could not be verified',
      voyageWrites: 'Blocked · This role could edit Voyages without approval',
      reviewable: 'Messaging request awaiting approval',
    }
    const state = key => {
      const value = snapshot[key]
      if (typeof value !== 'string' || !Object.hasOwn(states, value) ||
          (!snapshot.supported && ['reviewable','voyageWrites'].includes(value))) throw Error('Invalid connection state')
      return states[value]
    }
    if (snapshot?.ship !== ship || typeof snapshot.supported !== 'boolean') throw Error('Invalid roster')
    const lines = ['First mate · ' + state('firstMate'), 'Engineer · ' + state('engineer')]
    if ([snapshot.firstMate, snapshot.engineer].includes('held'))
      lines.push('An assignment doesn’t confirm that messaging is ready.')
    if (!snapshot.supported) lines.push('This Engine can’t verify messaging permissions.')
    if ([snapshot.firstMate, snapshot.engineer].includes('voyageWrites'))
      lines.push('The owner must restrict each blocked role to messaging before connecting it.')
    const choices = []
    if (typeof native.reviewMessaging === 'function' &&
        typeof native.answerMessaging === 'function') {
      if (snapshot.firstMate === 'reviewable') choices.push(['first-mate','First mate'])
      if (snapshot.engineer === 'reviewable') choices.push(['engineer','Engineer'])
    }
    if (!choices.length && [snapshot.firstMate, snapshot.engineer].includes('reviewable'))
      lines.push('Review is limited to messaging across this Ship. Approval is disabled in this build.')
    const answer = await display(win, { message: 'Crew connections · ' + ship, detail: lines.join('\n'),
      buttons: ['Close', ...choices.map(([,label]) => 'Compare ' + label + '…')], defaultId: 0, cancelId: 0, signal })
    if (!valid() || !Number.isInteger(answer?.response)) return 'dismissed'
    const choice = choices[answer.response - 1]
    if (!choice) return 'dismissed'
    const [role,label] = choice
    const prompt = await native.reviewMessaging(role)
    let submitted = false
    try {
      if (!valid() || prompt.ship !== ship || prompt.role !== role ||
          !Number.isSafeInteger(prompt.ticket) || prompt.ticket < 1 ||
          typeof prompt.code !== 'string' || !/^[A-F0-9]{4}-[A-F0-9]{4}$/.test(prompt.code) ||
          typeof prompt.rehearsal !== 'boolean' || (prompt.rehearsal && ship !== 'fixture')) return 'dismissed'
      const test = prompt.rehearsal
      const expires = prompt.expires
      if (expires !== null && (typeof expires !== 'string' ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(expires) ||
          !Number.isFinite(Date.parse(expires)))) throw Error('Invalid expiry')
      const expired = async () => {
        await display(win, { message: 'Request expired. No approval sent.', buttons: ['OK'], signal })
        return 'dismissed'
      }
      if (expires && Date.parse(expires) <= Date.now()) return await expired()
      // Session-supplied names are display hints only. Never format them as trusted instructions.
      if (!Array.isArray(prompt.session) || prompt.session.length !== 3 ||
          !prompt.session.every(s => typeof s === 'string' && /^[\p{L}\p{N} ._@/-]{1,64}$/u.test(s) && s.trim()))
        throw Error('Invalid session labels')
      const details = [
        'This role is vacant. Compare the code with the outside session you chose.',
        prompt.code,
        'Session details supplied by the requester (unverified) · ' + prompt.session.join(' · '),
        expires ? 'Request expires ' + new Date(expires).toLocaleString(undefined, {
          year:'numeric', month:'short', day:'numeric', hour:'numeric', minute:'2-digit', second:'2-digit', timeZoneName:'short',
        }) : 'A new request replaces this one.',
        test ? 'This tests messaging across the entire Ship. No live session will connect.'
          : 'This session can read earlier messages and send messages in the role’s threads across this Ship. Voyage filters limit notifications only.',
      ]
      if (!test) details.push('Approval grants messaging only. It doesn’t start a session or confirm delivery or billing.')
      const match = await display(win, { message: test ? 'Test connection · ' + label + ' on ' + ship
        : 'Assign ' + label + ' on ' + ship + ' to this outside session?',
        detail: details.join('\n\n'), buttons: ['Cancel',test ? 'Codes match' : 'Codes match · Assign role'],
        defaultId: 0, cancelId: 0, signal })
      if (!valid() || match?.response !== 1) return 'cancelled'
      if (expires && Date.parse(expires) <= Date.now()) return await expired()
      const result = await submit(() => {
        submitted = true
        return native.answerMessaging(prompt.ticket,true)
      })
      if (valid()) {
        const message = result === 'allowed'
          ? (test ? 'Test messaging approved for ' + label + '. No live session connected.'
            : label + ' assigned. Message delivery has not been checked.')
          : result === 'changedHolder'
            ? (test ? 'Test session changed. No approval sent.' : 'Session changed. Review the current request.')
            : (test ? 'Test outcome uncertain. Check the test record before retrying.'
              : 'Connection uncertain. Check role decisions before trying again.')
        await display(win, { message, buttons: ['OK'], signal })
      }
      return 'dismissed'
    } finally {
      if (!submitted) await native.answerMessaging(prompt.ticket,false)
    }
  }
  // Only the disposable native addon supplies these methods. There is no
  // renderer route and no way to edit or remove an existing permission.
  const limit = (role,label) => async (win, valid, signal) => {
    const atomic = cfg.atomicPreview === true
    const plan = await native.reviewLimits(role,atomic)
    let submitted = false
    try {
      if ((plan.atomic === true) !== atomic) throw Error('Permission preview unavailable')
      if (!valid() || plan.ship !== ship || plan.role !== role || !Number.isSafeInteger(plan.ticket) ||
          plan.ticket < 1 || !Number.isInteger(plan.remaining) || plan.remaining < 0 ||
          plan.remaining > (role === 'engineer' ? 11 : 12)) return 'dismissed'
      if (!plan.remaining) {
        await display(win,{message:'Test restrictions already recorded. Review a fresh session request separately.',buttons:['OK'],signal})
        return 'dismissed'
      }
      const answer = await display(win, {
        message:'Limit the test ' + label + ' role to messaging?',
        detail:'This records ' + plan.remaining + ' standing restrictions on the disposable Ship. They apply to future holders too. ' +
          (atomic ? 'All changes apply together or none do. ' : 'If interrupted, restrictions already recorded stay in place. ') +
          'Assigning a session still requires separate approval.',
        buttons:['Cancel','Limit to messaging'],defaultId:0,cancelId:0,signal,
      })
      if (!valid() || answer?.response !== 1) return 'cancelled'
      let result
      try {
        result = await submit(() => {
          submitted = true
          return native.answerLimits(plan.ticket,true)
        })
      } catch {
        if (!submitted) return 'cancelled'
        result = 'recheck'
      }
      if (atomic && typeof result === 'string' && /^retry:[1-9][0-9]{0,9}$/.test(result)) {
        const retry = Number(result.slice(6))
        let used = false
        try {
          if (!valid()) return 'dismissed'
          const choice = await display(win,{
            message:'Could not confirm the test restrictions for ' + label + '.',
            detail:'Retry the same change? If it already succeeded, the Engine returns the original receipt. Otherwise it checks the role again before applying it.',
            buttons:['Leave unconfirmed','Retry same change'],defaultId:0,cancelId:0,signal,
          })
          if (!valid() || choice?.response !== 1) return 'cancelled'
          result = await submit(() => {
            used = true
            return native.answerLimits(retry,true)
          })
        } finally {
          if (!used) await native.answerLimits(retry,false)
        }
      }
      if (valid()) await display(win,{
        message:result === 'restricted' ? 'Test restrictions recorded. No session assigned.'
          : atomic && result === 'refused' ? 'The Engine refused this change. No restrictions were applied.'
          : atomic ? 'Could not confirm the change. Check the test role before continuing.'
          : 'Some test restrictions may have been recorded. Open Crew → Limit test ' + label + ' to review the remaining changes.',
        buttons:['OK'],signal,
      })
      return 'dismissed'
    } finally {
      if (!submitted) await native.answerLimits(plan.ticket,false)
    }
  }
  function menu(focused, review, refresh) {
    const item = (label, action) => ({ label, click: () => run(focused(), action) })
    return { label: 'Crew', submenu: [
      item('Add First mate…', roles.firstMate), item('Add Engineer…', roles.engineer),
      item('Review First mate…', win => hosting.review('first-mate', win)),
      item('Review Engineer…', win => hosting.review('engineer', win)),
      ...require('./release-main.cjs').releaseItems({
        native, ship, check, display, item,
        // Refresh even after a lost reply or a closed sheet. Never retry the
        // mutation or end a process by role. A successor may already be there.
        async submit(write) {
          try { return await submit(write) }
          finally {
            if (!stopped && refresh) {
              // An observer timeout must not delay the owner's receipt.
              try { check(); void Promise.resolve(refresh()).catch(() => {}) } catch { /* Access changed. */ }
            }
          }
        },
      }),
      ...(typeof native.messagingConnections === 'function' ? [item('Crew connections…', connections)] : []),
      ...(ship === 'fixture' && typeof native.reviewLimits === 'function' && typeof native.answerLimits === 'function' ? [
        item('Limit test First mate…',limit('first-mate','First mate')),
        item('Limit test Engineer…',limit('engineer','Engineer')),
      ] : []),
      item('Check role decisions…'),
      // A crew that can only talk has no work to review.
      ...(review && !talk ? [item('Review request…', review)] : []),
    ] }
  }
  // Starts or resumes a role for the owner's message, and shows the sheet that approves the session
  // when it needs one. True once the session holds the role and can take the message.
  async function open(host, win, role, fresh) {
    let ready = false
    await run(win, async (win, valid) => {
      const out = await roles.add(win, role)
      if (out === 'registered') await host.refresh()
      else if (out !== 'existing') return out
      added = out === 'registered' ? 'Marlotte added this role to your Ship. It stays there if you cancel.\n\n' : ''
      const seat = () => host.view().roles.find(r => r.name === role)
      if (!seat()?.running && !(await host.act({ action: fresh ? 'new' : seat()?.resumable ? 'resume' : 'start', role }))?.ok) return 'dismissed'
      for (let i = 0, asked; i < 150 && valid(); i++) {
        const now = seat()
        if (!now?.running) return 'dismissed'
        if (now.status === 'idle' && !now.local && !now.notice) { ready = true; return 'dismissed' }
        if (now.notice === 'claim' && !asked) {
          asked = await hosting.review(role, win)
          if (asked !== 'allowed') { await host.act({ action: 'stop', role }); return asked }
          await host.act({ action: 'retry', role })
        } else await new Promise(go => setTimeout(go, 100))
      }
      return 'dismissed'
    })
    return ready
  }
  return {
    open,
    threads(role) { check(); return hosting.threads(role) },
    arm(input, signalInbox) {
      check()
      exchange ??= require('./crew-exchange.cjs').exchanges(ship, role => hosting.threads(role), signalInbox)
      return exchange.arm(input)
    },
    opening, menu,
    pages: require('./pages-main.cjs').pages({ native, ship, hostDir, check, submit, stopped: () => stopped }),
    structure: require('./structure-main.cjs').structure({
      native, ship, check, run, display, submit, stopped: () => stopped,
      parent: sender => require('electron').BrowserWindow.fromWebContents(sender),
    }),
    review(host, arm, selected) {
      return async (win, valid, signal) => {
        const voyage = selected?.()
        if (typeof voyage !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(voyage)) return 'noVoyage'
        const current = () => valid() && selected() === voyage
        const review = require('./crew-review.cjs').review({ ship, voyage, hostDir, check, reserve, host, offline,
          opening, threads: role => hosting.threads(role), arm, show: display, busy: () => !!exchange?.busy() })
        const status = await review(win, current, signal)
        if (current() && status !== 'dismissed') {
          const message = {
            unsent: 'Review request not sent. Check that both crew sessions are ready and idle.',
            requested: 'Instruction sent to First mate. Check Review request for the reply.',
            pending: 'First mate posted the request. No linked reply yet.',
            uncertain: 'Review status unavailable. Check both sessions before trying again.',
          }[status]
          await display(win, { message, detail: 'Ship ' + ship + ' · Voyage ' + voyage, buttons: ['OK'], signal })
        }
        return 'dismissed'
      }
    },
    hosting: {
      offline,
      ...(talk ? { talk: cfg.talk } : {}),
      providerBlocked: !offline && !talk,
      async checkPrevious(saved) {
        if (offline || talk || stopped || saved?.ship !== ship || !saved.holder ||
            typeof saved.role !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(saved.role))
          throw Error('Recovery unavailable')
        const outcome = await beforeResume(saved,true)
        if (stopped || (outcome !== false && outcome !== 'checked-only')) throw Error('Recovery unavailable')
        return outcome === false ? 'may-still-run' : outcome
      },
      history: require('./crew-history.cjs').crewHistory({ ship, hostDir, check, threads: role => hosting.threads(role) }),
      // The signed package proves image identity, not the account,
      // subscription-only charging or an Engine work grant. Only the
      // offline rehearsal has a qualified launch path in this build.
      async prepare(input) {
        check()
        return hosting.prepare(input)
      },
      checkLaunch() {
        check()
        if ((!offline && !talk) || stopped) return false
        integrity.checkLaunch()
        return true
      },
    },
    stop() { stopped = true; offline?.stop(); exchange?.close(); abort?.abort(); roles.stop(); hosting.stop(); return Promise.allSettled([...pending]) },
  }
}

async function serve(journal, handle, broadcast, quit, pinMessage) {
  if (started) throw Error('Crew service already started')
  started = true
  const take = supplied
  supplied = undefined
  let runtime
  if (take) {
    if (require('./package.json').buildPlan.journal !== journal) throw Error('Unexpected crew journal')
    const integrity = take(process.resourcesPath, journal)
    await integrity.checkEngine()
    runtime = connect(journal, integrity.native, undefined, integrity)
  }
  if (runtime?.hosting.talk) runtime.hosting.open = (sender, role, fresh) => runtime.open(host, require('electron').BrowserWindow.fromWebContents(sender), role, fresh)
  const host = require('./crew-host.cjs').serve(journal, handle, broadcast, quit, runtime?.hosting, pinMessage)
  if (!runtime) return host
  if (runtime.structure) {
    handle('structure-read', runtime.structure.read)
    handle('structure-edit', runtime.structure.save)
  }
  const armExchange = input => runtime.arm(input, host.signalInbox)
  if (runtime.pages) {
    const { pages } = runtime
    handle('pages-list', pages.list)
    handle('pages-read', pages.page)
    handle('pages-draft', pages.draft)
    handle('pages-keep', pages.keep)
    handle('pages-discard', pages.discard)
    handle('pages-use-saved', pages.useSaved)
    handle('pages-save', pages.save)
  }
  return { ...host, hasStructure: !!runtime.structure, hasPages: !!runtime.pages, armExchange, menu: (focused, selected) => runtime.menu(focused, runtime.review(host, armExchange, selected), host.refresh), threads: runtime.threads, opening: runtime.opening,
    close() { return Promise.all([runtime.stop(), host.close()]) },
    quit() { return Promise.all([runtime.stop(), host.quit()]) },
  }
}
function supplyOffline(pins) {
  supply(require('./crew-startup.cjs').offlineBootstrap(pins))
}
module.exports = { supply, supplyOffline, serve, connect }
