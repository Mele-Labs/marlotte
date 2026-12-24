'use strict'
// The owner's confirmation for a role binding the app launched: one native message box in the main
// process, shown over the window that launched the session. Nothing here reads a renderer, IPC or a
// token. The adapter owns the claim and its single-use `finish(button)`; this presenter only shows
// the adapter's facts and reports the one button pressed. Cancel is the default and what closing
// does; Decline is a separate answer; Approve is offered only when the preview is complete and
// eligible. Stop, quit, the window closing and expiry each cancel, and a later dialog answer is
// dropped. A code comparison for a session started outside the app is a different prompt.

// The Engine's registries (marlotte-engine-api ops/authority.rs). Anything else is not complete.
const CAPABILITIES = {
  'voyage.read': 'Read Voyages', 'voyage.write': 'Change Voyages', 'voyage.close': 'Close Voyages',
  'threads': 'Threads', 'assignments.manage': 'Manage assignments', 'crew.bind': 'Bind crew roles',
  'crew.roles': 'Change crew roles', 'authority.delegate': 'Give its permissions to others',
  'ship.settings': 'Ship settings', 'app.settings': 'App settings', 'external.merge': 'Merge outside Marlotte',
  'external.paid_runs': 'Paid runs', 'external.release': 'Release outside Marlotte', 'narrative.write': 'Write narratives',
}
const MODES = { prohibited: 'Never', approval_required: 'Asks you first', notify: 'Does it and tells you after', automatic: 'Does it without asking' }
const SOURCES = ['default', 'owner', 'delegated', 'migrated']
const PERIODS = { month: 'a month', none: 'in total' }
const BUTTONS = ['Cancel', 'Decline', 'Approve']
const [CANCEL, DECLINE, APPROVE] = [0, 1, 2]
const MAX_TIMER = 2 ** 31 - 1

const str = v => typeof v === 'string' && v.length > 0
// Literal text from the adapter, never markup or layout: control, format and bidi characters
// become spaces, runs of space collapse, and the result is cut to `max` code points.
function text(v, max = 80) {
  if (typeof v !== 'string') return ''
  const flat = v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()
  const points = [...flat]
  return points.length > max ? points.slice(0, max - 1).join('') + '…' : flat
}
const quoted = v => '“' + (text(v, 60) || 'unnamed') + '”'
function time(iso) {
  const at = typeof iso === 'string' ? Date.parse(iso) : NaN
  return Number.isFinite(at) ? at : undefined
}

const used = new WeakSet()
const exact = (v, max = 80) => str(v) && text(v, max) === v && [...v].length <= max
const own = (map, key) => str(key) && Object.hasOwn(map, key)
function rule(r, ship, now) {
  if (!r || typeof r !== 'object' || !own(CAPABILITIES, r.capability) || !exact(r.scope, 120) || !own(MODES, r.mode)) return
  if (!SOURCES.includes(r.source) || r.known !== true || typeof r.held !== 'boolean' || typeof r.expired !== 'boolean') return
  const fresh = r.id === undefined || r.id === null
  if (r.new !== fresh || (fresh && r.source !== 'default') || (!fresh && !str(r.id))) return
  if (typeof r.delegable !== 'boolean' || (!fresh && !exact(r.id)) || (r.parent != null && !exact(r.parent))) return
  if (r.not_after != null && (!exact(r.not_after) || time(r.not_after) === undefined || r.expired !== (time(r.not_after) <= now))) return
  const paid = r.conditions
  if (r.capability === 'external.paid_runs' && !r.expired && r.mode !== 'prohibited' && paid == null) return
  if (paid !== undefined && paid !== null) {
    if (r.capability !== 'external.paid_runs' || !exact(paid.provider) || !paid.budget || (paid.account != null && !exact(paid.account))) return
    const { unit, limit, period } = paid.budget
    if (!exact(unit, 24) || !Number.isSafeInteger(limit) || limit < 0 || !own(PERIODS, period)) return
  }
  const scope = r.scope === 'ship:' + ship ? 'this Ship' : r.scope
  let line = CAPABILITIES[r.capability] + ' (' + scope + '): ' + MODES[r.mode]
  if (paid) line += ', up to ' + paid.budget.limit + ' ' + paid.budget.unit + ' ' + PERIODS[paid.budget.period]
    + ' with ' + paid.provider + (paid.account == null ? ', no account restriction' : ', account ' + paid.account)
  if (r.delegable) line += ', can delegate'
  if (r.parent != null) line += ', from ' + r.parent
  if (r.not_after != null) line += ', ends ' + r.not_after
  if (r.expired) line += ', expired'
  if (r.held) line += ', held for review'
  const automatic = !r.expired && !r.held && ['automatic', 'notify'].includes(r.mode)
  return { name: CAPABILITIES[r.capability], line, fresh, held: r.held,
    risk: automatic && r.capability.startsWith('external.'), delegate: automatic && r.capability === 'authority.delegate',
    deadline: !r.expired && r.not_after ? time(r.not_after) : Infinity }

}

// The message box for one claim, or why it can't be shown. Only identity facts it can't name stop
// it; an incomplete or ineligible preview still shows, with Decline and Cancel only.
function describe(facts, now = Date.now()) {
  const f = facts && typeof facts === 'object' ? facts : {}
  const ship = text(f.ship, 40), role = f.role && typeof f.role === 'object' ? f.role : {}
  const title = text(role.title, 40) || text(role.id, 40)
  const expires = time(f.expires)
  if (!ship || !str(role.id) || !title || expires === undefined) return { error: 'malformed' }
  if (expires <= now) return { error: 'expired' }
  const labels = f.labels && typeof f.labels === 'object' ? f.labels : {}
  const holder = f.holder === null || f.holder === undefined ? null : f.holder
  if (holder !== null && (typeof holder !== 'object' || !str(holder.binding))) return { error: 'malformed' }

  const p = f.preview && typeof f.preview === 'object' ? f.preview : null
  const rules = p && Array.isArray(p.rules) ? Array.from(p.rules, r => rule(r, f.ship, now)) : []
  const identity = exact(f.ship, 40) && exact(role.id, 64) && exact(role.title, 40)
    && [labels.provider,labels.harness,labels.label].every(v => exact(v, 60))
    && (f.holder === null || (holder && exact(holder.binding) && Number.isSafeInteger(holder.epoch) && holder.epoch >= 0))
  const complete = !!p && p.version === 1 && p.ship === f.ship && p.role === role.id && exact(p.name, 64) && Array.isArray(p.rules) && rules.every(Boolean)
  const held = complete && rules.some(r => r.held)
  const canBind = !!identity && complete && !held && f.canBind === true

  const deadline = complete ? Math.min(expires, ...rules.map(r => r.deadline)) : expires
  const lines = [
    'Ship: ' + ship,
    'Role: ' + title + ' (' + text(role.id, 64) + ')',
    'From: ' + quoted(labels.label) + ', ' + quoted(labels.harness) + ' by ' + quoted(labels.provider) + ', started by Marlotte on this Mac',
    f.holder === undefined ? 'Current holder unknown.' : holder ? 'Another session holds ' + title + ' now. If you approve, it stops working as the role.' : 'Nobody holds ' + title + ' now.',
    'Request expires ' + new Date(expires).toISOString() + '.',
    identity ? 'Cancel leaves the request pending. Decline rejects it.' : 'Cancel leaves the request pending.',
  ]
  if (deadline < expires) lines.push('A rule expires earlier. Review again at ' + new Date(deadline).toISOString() + '.')
  if (holder) lines.push('Current binding: ' + text(holder.binding) + ', epoch ' + (Number.isSafeInteger(holder.epoch) ? holder.epoch : 'unknown'))
  if (!identity) lines.push('The session details are incomplete or shortened. Approval is unavailable.')
  if (complete && !held && f.canBind !== true) lines.push('Marlotte could not verify this session for approval.')
  if (complete) {
    lines.push('Role name: ' + p.name)
    const risky = rules.filter(r => r.risk)
    if (risky.length) lines.push('Engine permissions that may run without asking first, subject to applicable checks: ' + risky.map(r => r.name).join(', ') + '.')
    if (rules.some(r => r.delegate)) lines.push('This role may delegate eligible permissions without asking first.')
    lines.push('These Engine rules do not cover every action in other apps.')

    const kept = rules.filter(r => !r.fresh), fresh = rules.filter(r => r.fresh)
    if (kept.length) lines.push('', 'Rules it keeps:', ...kept.map(r => '• ' + r.line))
    if (fresh.length) lines.push('', 'Default rules it gets:', ...fresh.map(r => '• ' + r.line))
    if (!rules.length) lines.push('', 'It gets no rules beyond holding the role.')
    if (held) lines.push('', 'A rule is held for review, so you can’t approve here yet.')
  } else lines.push('', 'Marlotte couldn’t read the role’s full rules, so you can’t approve here.' + (identity ? ' You can decline or cancel.' : ''))

  const buttons = !identity ? [BUTTONS[CANCEL]] : canBind ? [...BUTTONS] : BUTTONS.slice(0, 2)
  return {
    canBind, deadline,
    options: {
      type: 'question', buttons, defaultId: CANCEL, cancelId: CANCEL, noLink: true,
      title: 'Role request', message: 'Let this session hold ' + title + '?', detail: lines.join('\n'),
    },
  }
}

function electronShow(parent, options) {
  return require('electron').dialog.showMessageBox(parent, options)
}

// `show(parent, options)` resolves to `{response}`, as Electron's dialog does; tests replace it.
function presenter({ show = electronShow, now = () => Date.now() } = {}) {
  let current = null, stopped = false

  // `prompt` is the adapter's: `facts` as `describe` reads them and `finish(answer)`, called at most
  // once with 'cancel', 'decline' or 'bind'. `words` are the owner's own session's (own-role.cjs): a message
  // and two buttons, Cancel and the one that approves, in place of the full facts. Resolves to `{answer, outcome}` or `{answer, error}`.
  async function ask(parent, prompt) {
    if (!prompt || typeof prompt.finish !== 'function') throw new TypeError('prompt needs finish')
    if (used.has(prompt)) return { error: 'consumed' }
    used.add(prompt)
    let consumed = false
    const finish = async answer => {
      if (consumed) return { answer, error: 'consumed' }
      consumed = true
      try { return { answer, outcome: await prompt.finish(answer) } }
      catch { return { answer, error: 'unknown' } } // Never retried; the adapter reconciles.
    }
    const refuse = async error => ({ ...(await finish('cancel')), error })
    if (stopped) return refuse('stopped')
    if (current) return refuse('busy')
    if (!parent || typeof parent.isDestroyed !== 'function' || parent.isDestroyed()) return refuse('window')
    const view = describe(prompt.facts, now())
    if (view.error) return refuse(view.error)

    const words = view.canBind ? prompt.words : undefined
    const abort = new AbortController()
    let reason = null
    let showing = true
    const end = why => { reason ??= why; abort.abort() }
    const closing = () => {
      reason ??= 'window'
      setImmediate(() => { if (showing) abort.abort() })
    }
    const closed = () => end('window')
    const expiry = setTimeout(() => end('expired'), Math.min(MAX_TIMER, Math.max(0, view.deadline - now())))
    expiry.unref?.() // A pending expiry never holds the app open on quit.
    parent.once?.('close', closing)
    parent.once?.('closed', closed)
    const self = { end }
    current = self
    let response
    try { ({ response } = await show(parent, { ...view.options, ...words, signal: abort.signal })) }
    catch { end('failed') }
    finally {
      showing = false
      clearTimeout(expiry)
      parent.removeListener?.('close', closing)
      parent.removeListener?.('closed', closed)
      if (current === self) current = null
    }
    if (!reason && (parent.isDestroyed() || stopped)) reason = stopped ? 'stopped' : 'window'
    if (!reason && now() >= view.deadline) reason = 'expired'
    if (reason) return refuse(reason)
    const answer = words ? response === 1 ? 'bind' : 'cancel' : response === APPROVE && view.canBind ? 'bind' : response === DECLINE && view.options.buttons.length > DECLINE ? 'decline' : 'cancel'
    return finish(answer)
  }

  return {
    ask,
    // On session stop or window change: the open dialog closes and its answer is never delivered.
    cancel() { current?.end('stopped') },
    // On quit: as cancel, and no later prompt is shown.
    stop() { stopped = true; current?.end('stopped') },
  }
}

// One rule as the message box says it.
const ruleLine = (r, ship) => rule(r, ship, Date.now()).line

module.exports = { presenter, describe, ruleLine }
