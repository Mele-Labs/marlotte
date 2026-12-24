'use strict'
// The Sitting's one write path: the owner answers a requested decision, or
// accepts a handback or sends it back, recorded in the Voyage journal through
// the pinned CLI.
//
// The renderer names only what it answers and the owner's words. This host
// builds the whole input from the record it read, and refuses anything that is
// not one of the three shapes below, whatever asks for it. The caller is
// person:owner, asserted: the Engine takes this app's word for who it is (K6).
//
// Commit before acknowledging. Each action gets its idempotency key and is
// written to disk before the CLI runs. An outcome this host did not see is
// reconciled by that key before anything is sent again; an action made while
// the Engine is away is held and says so.
//
// Whether an answer is still wanted is checked against the whole journal, not
// the brief: the brief keeps only the newest handbacks and decisions.
//
// A return is a kind only version 2 of voyage.record and voyage.entries knows,
// and version 1 of voyage.entries leaves returns out. Both are pinned to 2, so
// a return is seen when it is checked for and when its key is looked up.
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const decisionText = require('./decision-text.cjs')
const acceptance = require('./acceptance.cjs')
const presses = require('./presses.cjs')
const { QUESTION, still } = require('./plan-approval.cjs')

const CALLER = 'person:owner'
const SOURCE = 'owner in the desktop'
const LIMIT = 4096
// The owner's words, at most. The renderer holds the same limit.
const WORDS = 2000
// A copied question is cut to fit the input, never to less than this.
const KEEP = 120
const digest = data => createHash('sha256').update(data).digest('hex')
const need = condition => { if (!condition) throw Error('Refused') }
const text = (s, max = LIMIT) => typeof s === 'string' && s.trim().length > 0 && Buffer.byteLength(s) <= max
const id = s => typeof s === 'string' && /^[\x21-\x7e]{1,128}$/.test(s)
const exactly = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).sort().join() === [...keys].sort().join()

// The plan a decision asks about: the plan entry one of its refs names by its
// exact id. `current` while that is the plan in force, which the Engine takes to
// be the live one with the highest revision, then the newest. A decision that
// names no plan has none, and no plan can make its answer stale. `changed` is when
// the plan that replaced it was recorded, when the journal says.
function planOf(decision, all) {
  const newest = plans => plans.reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
  const plans = all.filter(x => x.kind === 'plan')
  const missing = decision.refs?.find(r => r.id?.startsWith('ve_') && !all.some(x => x.id === r.id))
  if (missing) return { entry: missing.id, missing: true, current: false }
  const named = newest(plans.filter(p => decision.refs?.some(r => r.id === p.id)))
  if (!named) return
  const current = newest(plans.filter(p => !all.some(x => x.supersedes === p.id))) === named
  const inForce = upto => newest(plans.filter(p => p.seq <= upto && !plans.some(x => x.supersedes === p.id && x.seq <= upto)))
  const changed = current ? undefined : plans.findLast(p => p.seq > named.seq && inForce(p.seq - 1) === named)?.recorded_at
  return { entry: named.id, revision: named.body.revision, current, ...(changed ? { changed } : {}) }
}

const sameWork = (all, entry) => {
  const live = all.filter(x => x.kind === 'plan' && !all.some(y => y.supersedes === x.id)).reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined)
  return !!live && still(all, all.find(x => x.id === entry), live)
}

// The only three records this app may write, field for field.
function permitted(input) {
  need(exactly(input, input?.kind === 'decision' ? ['voyage', 'kind', 'level', 'supersedes', ...(input.refs ? ['refs'] : []), 'body'] : ['voyage', 'kind', 'level', 'body']))
  need(/^[a-z0-9-]{1,64}$/.test(input.voyage) && input.level === 'recorded')
  const b = input.body
  if (input.kind === 'decision') {
    need(id(input.supersedes) && exactly(b, ['question', 'status', 'resolution', 'source']) &&
      text(b.question) && b.status === 'resolved' && text(b.resolution) && b.source === SOURCE)
    // Only the word on a plan names anything else: the plan it is about.
    need(!input.refs || (b.question === QUESTION.question && input.refs.length === 1 && exactly(input.refs[0], ['kind', 'id']) && input.refs[0].kind === 'url' && id(input.refs[0].id)))
  } else if (input.kind === 'return') {
    need(exactly(b, ['assignment', 'handback', 'reason']) && id(b.assignment) && id(b.handback) && text(b.reason))
  } else {
    need(input.kind === 'acceptance' && exactly(b, ['assignment', 'accepted_by', 'judgment']) &&
      id(b.assignment) && b.accepted_by === 'owner' && text(b.judgment))
  }
  need(Buffer.byteLength(JSON.stringify(input)) <= LIMIT)
  return input
}

class Offline extends Error {}
class Unknown extends Error {}
// The owner's words don't fit in one record. Nothing was written down or sent.
class TooLong extends Error { constructor() { super('Too long') } }
// The result pressed on isn't the one there is now, so nothing was taken.
class Moved extends Error {}
// An answer that couldn't be written down, so it wasn't taken.
class Unsaved extends Error {}
// The journal is longer than the desktop reads, so whether a target is still open can't be checked, now or later.
class Unreadable extends Error {}

// The decision's question is copied into the answer so the record reads on its
// own. When the question and the owner's words don't fit together, the copy is
// cut on a character boundary and ends in an ellipsis, as the brief cuts text;
// `supersedes` still names the whole question. The owner's words are never cut.
function fit(input) {
  const size = x => Buffer.byteLength(JSON.stringify(x))
  if (size(input) <= LIMIT) return input
  if (input.kind !== 'decision') throw new TooLong()
  const chars = [...input.body.question]
  const cut = k => ({ ...input, body: { ...input.body, question: chars.slice(0, k).join('').trimEnd() + '…' } })
  let lo = Math.min(KEEP, chars.length - 1), hi = chars.length - 1
  if (size(cut(lo)) > LIMIT) throw new TooLong()
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (size(cut(mid)) <= LIMIT) lo = mid
    else hi = mid - 1
  }
  return cut(lo)
}
// Decisions name who they wait on in free text. The owner, or a person caller, is the owner.
const owner = w => w === 'owner' || (typeof w === 'string' && w.startsWith('person:'))
// `field` is the input field a bad_input names.
class Refusal extends Error { constructor(code, message, field) { super(message); this.code = code; this.field = field } }
// Each op at the one version this host was built for. A reply under any other is not believed.
const VERSION = { 'voyage.record': 2, 'voyage.entries': 2 }

// One CLI call as the owner. Exit 2 is the CLI's "no Engine answered": it never
// connected, so nothing was sent. A reply the host can't read, a timeout or a
// crash leaves the outcome unknown.
function call(binding, op, input, key) {
  need(op === 'voyage.record' ? !!key : op === 'voyage.entries')
  need(digest(fs.readFileSync(binding.cli)) === binding.cliHash)
  // Pinned: a newer version of either is a change the desktop hasn't been built for.
  const args = ['--json', '--caller', CALLER, 'call', op, '--op-version', String(VERSION[op]), ...(key ? ['--idempotency-key', key] : []), '--input', JSON.stringify(input)]
  return new Promise((resolve, reject) => {
    execFile(binding.cli, args, {
      env: { MARLOTTE_FLEET_HOME: binding.home, PATH: '/usr/bin:/bin' },
      timeout: binding.timeout ?? 10_000, maxBuffer: 1024 * 1024,
    }, (error, stdout) => {
      if (error && error.code === 2) return reject(new Offline())
      let reply
      try { reply = JSON.parse(stdout) } catch { return reject(new Unknown()) }
      const mine = reply?.receipt?.op === op && reply.receipt.v === VERSION[op] && reply.receipt.caller?.kind === 'person' && reply.receipt.caller.id === 'owner'
      if (!error && reply?.ok === true && mine && reply.result && typeof reply.result === 'object') return resolve(reply.result)
      // The Engine answered and said no; nothing was recorded.
      if (error?.code === 1 && reply?.ok === false && mine && typeof reply.error?.code === 'string')
        return reject(new Refusal(reply.error.reason ?? reply.error.code, String(reply.error.message ?? ''), reply.error.field))
      reject(new Unknown())
    })
  })
}

// How often an answer that may still land late is looked up, once for each refresh that reached the Engine.
const LOOKUPS = 10

// What the owner may say. Everything else about the record comes from the host.
const WORD = { answer: 'answer', accept: 'judgment', return: 'reason' }
function request(r) {
  // An answer from the card says which option is chosen, by number, or null for none. Beside an
  // option, the words may be empty.
  // Accept and Send back name the handback they were drawn for.
  const result = ['accept', 'return'].includes(r?.action)
  const picks = r?.action === 'answer' && Object.hasOwn(r, 'pick')
  // An accept or a send-back says which result was on the page, and an answer about a plan which plan.
  const plan = r?.action === 'answer' && Object.hasOwn(r, 'plan')
  need(Object.hasOwn(WORD, r?.action) && exactly(r, ['action', 'target', WORD[r.action], ...(picks ? ['pick'] : []), ...(plan ? ['plan'] : []), ...(result ? ['handback'] : [])]))
  need(!result || id(r.handback))
  need(!plan || id(r.plan))
  need(!picks || r.pick === null || (Number.isInteger(r.pick) && r.pick >= 0))
  need(id(r.target) && (text(r[WORD[r.action]], WORDS) || (picks && r.pick !== null && r.answer === '')))
  return r
}

function open(binding, { read, changed }) {
  const file = join(binding.state, 'pending.json')
  const records = require('./private-files.cjs')
  const check = () => {
    if (binding.crew) require('./crew-state.cjs').verify({ ...binding.crew, home: binding.home, repo: binding.repo, state: binding.state })
  }
  check()
  // Whether the file may differ from what is kept here, because a write failed. Any later write puts it right.
  let unsaved = false
  // Each press made here (presses.cjs). It is kept beside the crew's conversations, which every build of the app reads,
  // as a press made in one can go to First mate from the next. Lines are only added, so two builds open at once lose
  // none. One that couldn't be written costs their press on Send, or on Approve again.
  const proofs = presses.fileIn(binding.crew?.hostDir ?? binding.state)
  let kept = ''
  try { kept = records.readText(proofs) } catch { /* none yet, or none that can be read */ }
  // Cut off by a stop, the last line would spoil the next.
  if (kept && !kept.endsWith('\n')) try { records.append(proofs, '') } catch { /* known until the app stops */ }
  const book = presses.parse(kept)
  // Nothing pressed here was on record when the app opened.
  const blank = !kept
  const keep = line => { book.add(line); try { records.append(proofs, line) } catch { /* known until the app stops */ } }
  if (!book.telling()) keep(presses.TOLD)
  const prove = a => {
    const entry = { key: a.key, body: a.input.body }, target = presses.targetOf(a.input)
    if (book.meant.get(a.key) !== target) keep(['for', a.key, target])
    if (a.input.kind === 'acceptance' && a.handback && !book.saw(entry).some(x => x.handback === a.handback && x.step === a.step)) keep(['saw', a.key, a.handback, a.step ?? null])
    // One an older build held goes from this one, so it counts from here, even when that build kept its proof.
    if (!book.told(entry)) keep(JSON.parse(presses.proof(entry)))
  }
  // The owner's press to put accepted work into the project.
  const bring = (key, voyage) => keep(['in', key, new Date().toISOString(), voyage])
  // And to leave it out.
  const leaveOut = key => keep(['out', key, new Date().toISOString()])
  const save = actions => {
    check()
    records.writeJson(file, { version: 1, actions })
    unsaved = false
  }
  // Sent, and may still reach the journal though it no longer counts: found stale, or cut off by a stop.
  const late = a => a.tried && (a.state === 'stale' || a.reason === 'interrupted')
  // Nothing found `sending` at the start is sent by itself: the press may never have been taken, or the send
  // may have landed or been refused, and that not been written down. It is looked up, then shown as not recorded.
  // It stays `sending` on disk until it has been looked up, however often the app stops before that.
  const cut = new WeakSet(), stopped = a => a.state === 'sending' && cut.has(a)
  // What isn't settled is kept over a restart, with the owner's words. A stale one that may still land is kept
  // only for an action on the same target that must look it up first.
  let actions = []
  try {
    const stored = records.readJson(file)
    need(stored.version === 1 && Array.isArray(stored.actions))
    const kept = a => !['recorded', 'stale'].includes(a.state)
    actions = stored.actions.filter(a => kept(a) || (late(a) && stored.actions.some(b => b.target === a.target && kept(b))))
      .map(a => ({ ...a, input: permitted(a.input), ...(a.state === 'sending' ? { tried: true } : {}),
        // A send-back names its handback. An accept written down before the shown handback was kept has none, so it can only be stale.
        ...(a.input?.kind === 'return' ? { handback: a.input.body.handback } : {}) }))
  } catch (e) { if (e.code !== 'ENOENT') throw e }
  for (const a of actions) if (a.state === 'sending') cut.add(a)
  // An answer that never reached the journal from another build of the app, which kept it in a slot of its own. It is
  // shown here as not recorded and never goes by itself. It keeps its key, so it is looked up, and the same words
  // sent again are recorded once. That build's own file is left as it is. Accepting work and
  // sending it back stay behind for now: they need the result's own screen to be shown on.
  if (binding.crew) {
    const left = []
    for (const slot of fs.readdirSync(binding.crew.hostDir).filter(x => /^sitting-[a-zA-Z0-9]{6}$/.test(x))) {
      const other = join(binding.crew.hostDir, slot, 'pending.json')
      if (other !== file) try {
        const { version, actions: theirs } = records.readJson(other)
        for (const a of version === 1 ? theirs : []) if (a.input?.kind === 'decision' && !['recorded', 'stale'].includes(a.state) && id(a.key) && id(a.target)) left.push({ ...a, input: permitted(a.input) })
      } catch { /* that slot has none, or none that can be read */ }
    }
    for (const a of left.sort((a, b) => a.at < b.at ? 1 : -1)) if (!actions.some(x => x.target === a.target || x.key === a.key))
      actions.push({ ...a, state: 'refused', reason: 'interrupted', tried: true, final: undefined })
  }
  save(actions)
  // Held by a build that kept no proof, they were still pressed here.
  for (const a of actions) prove(a)
  let busy = Promise.resolve(), looking
  // How often each was looked up, and what had settled its target, in which journal by its newest entry, when each was last checked.
  const looked = new WeakMap(), checked = new WeakMap()

  // Written down first, in one write, so a write that fails changes nothing here.
  const write = changes => {
    const at = new Date().toISOString(), next = new Map(changes.map(([a, change]) => [a, { ...a, ...change, at }]))
    save(actions.map(a => next.get(a) ?? a))
    for (const [a, n] of next) Object.assign(a, n)
    for (const a of next.keys()) changed(a.state)
  }
  const update = (action, change) => write([[action, change]])
  // How a try ended without its answer recorded. If that can't be written down either, it is
  // kept and shown from memory, and written on a later poll or with the next change.
  const end = (...changes) => {
    try { write(changes) } catch {
      unsaved = true
      for (const [a, change] of changes) Object.assign(a, change, { at: new Date().toISOString() })
      for (const [a] of changes) changed(a.state)
    }
  }

  // Whether the target still waits on the owner, from a fresh read of the whole
  // journal. A journal too long to read whole can't be checked.
  // A handback waits on the owner while it is its assignment's newest, no acceptance
  // covers it (acceptance.cjs) and nothing sent that handback back. An accept or
  // a send-back applies only to the handback the owner was shown: a newer one,
  // which they never saw, makes it stale. An answer about a plan applies only
  // while that plan is in force, and `reason` says when that alone made it stale.
  async function current(action) {
    const { all, partial } = await read(action.input.voyage)
    need(Array.isArray(all))
    if (partial) throw new Unreadable()
    const t = action.target
    const x = all.find(y => y.id === t)
    if (!x || all.some(y => y.supersedes === t)) return { waits: false }
    if (action.input.kind === 'decision') {
      // A quiz answer can be changed, so the owner's own answer from this app can be answered again.
      // So can whatever stands in the owner's name on a plan, once the plan is another.
      const theirs = x.body?.status === 'resolved' && x.caller === CALLER && (x.body.source === SOURCE || !!action.input.refs)
      if (x.kind !== 'decision' || !(theirs || (x.body?.status === 'requested' && owner(x.body.waiting_on)))) return { waits: false }
      const plan = planOf(action.input.refs ? action.input : x, all)
      // An answer about a plan is about its words. A step that only moved on since doesn't change them.
      if (action.input.refs && plan && !plan.missing && !plan.current && sameWork(all, plan.entry)) return { waits: true }
      return plan?.current === false ? { waits: false, reason: plan.missing ? 'plan_missing' : 'plan_replaced' } : { waits: true }
    }
    const live = y => !all.some(z => z.supersedes === y.id)
    const back = all.filter(y => y.kind === 'handback' && y.body?.assignment === t && live(y)).at(-1)
    // Given out again since, so what was reported for it is history.
    const work = acceptance.open(all, book)
    if (x.kind === 'assignment' && work.deciding(x.body.step)?.id !== t) return { waits: false }
    const waiting = x.kind === 'assignment' && back &&
      // The Engine takes no send-back once anything of the assignment was accepted.
      (action.input.kind === 'return' ? !all.some(y => y.kind === 'acceptance' && y.body?.assignment === t && live(y))
        : !work.settled(t, action.step)) &&
      !all.some(y => y.kind === 'return' && y.body?.handback === back.id && live(y))
    return { waits: !!waiting && back.id === action.handback }
  }

  // An accept of a step, `row`, that says something else now.
  const reworded = (a, row) => !!a.step && !!row?.title && acceptance.asks(row) !== a.step
  // Whether an entry is a press made in this app, word for word, and what was on show at it. The Engine keeps a key once
  // for each caller, so anyone else can record under the owner's: it counts only as the owner, and for what it was pressed on.

  async function reconcile(action) {
    const { entries } = await call(binding, 'voyage.entries', { voyage: action.input.voyage, key: action.key })
    need(Array.isArray(entries) && entries.length <= 1)
    const found = entries[0]
    if (found) need(found.key === action.key && found.caller === CALLER && found.kind === action.input.kind)
    return found
  }

  // The changes when an answer is in the journal. Any other to the same question, `newer` too, then comes second.
  function landed(action, entry, newer) {
    return [...actions.filter(x => x !== action && x.target === action.target && (x === newer || ['refused', 'stale'].includes(x.state)))
      .map(a => [a, { state: 'stale', reason: 'earlier_recorded' }]),
    [action, { state: 'recorded', reason: undefined, entry: entry.id, seq: entry.seq }]]
  }

  // What the journal shown says settled the target of one shown as not recorded: its own send may have landed.
  const settling = (a, view) => {
    if (!(a.state === 'refused' || (late(a) && a.reason !== 'earlier_recorded')) || a.input.voyage !== view?.voyage?.slug) return
    if (a.input.kind === 'decision') return view.decisions.some(d => d.entry === a.target && owner(d.waiting)) ? undefined : 'closed'
    const x = answerable(view, a.target)
    if (!x?.handback) return 'gone'
    return x.accepted?.own || (a.input.kind === 'return' && x.final) ? 'accepted' : x.handback.returned ? 'returned' : x.handback.entry !== a.handback ? x.handback.entry : undefined
  }

  // An answer that may still reach the journal late is only looked up, never sent again, and only so often,
  // then once more each time the journal, or what settled its target, changes while it is settled. One the journal doesn't have then was settled by someone else.
  // It waits outside the queue, so it never holds up a press.
  async function look(view) {
    for (const a of actions.filter(x => late(x) || x.state === 'refused')) {
      const how = settling(a, view), last = checked.get(a)
      const due = how && (last?.through !== view.voyage.through || last.how !== how)
      const n = looked.get(a) ?? 0
      if (!due && !(late(a) && n < LOOKUPS)) continue
      looked.set(a, n + 1)
      try {
        // The brief may leave out a question that is still open, so the whole journal says. One too long to read can't.
        const gone = due && a.state === 'refused' && await current(a).then(c => !c.waits && !c.reason, e => { if (!(e instanceof Unreadable)) throw e })
        const entry = a.tried && await reconcile(a)
        if (!actions.includes(a)) continue
        // Found but not written down, it stays as it was and is found again.
        if (entry) { write(landed(a, entry)); continue }
        if (due) checked.set(a, { how, through: view.voyage.through })
        if (gone && a.state === 'refused') end([a, { state: 'stale', reason: undefined }])
        // The view stops saying it is being checked.
        else if (due && a.tried && last?.how !== how) changed()
      } catch {}
    }
  }

  // Sends one action, after a fresh check that it is still wanted. A held or
  // unknown action is first looked up by its key, so nothing is recorded twice. So is
  // an earlier answer to the same question that was sent and then found stale.
  async function deliver(action) {
    const before = action.state
    let sent = false
    try {
      if (action.tried) {
        const found = await reconcile(action)
        if (found) {
          sent = true
          return write(landed(action, found))
        }
        if (stopped(action)) return update(action, { state: 'refused', reason: 'interrupted' })
      }
      for (const a of actions.filter(x => x !== action && x.target === action.target && x.tried)) {
        const found = await reconcile(a)
        if (!found) continue
        return end(...landed(a, found, action))
      }
      const { waits, reason } = await current(action)
      if (!waits) return end([action, { state: 'stale', reason }])
      // Never sent before it is written down. `unsaved` says that is why it waits, not a check that failed.
      try { update(action, { state: 'sending', tried: true, reason: undefined }) }
      catch { return end([action, { state: 'unchecked', reason: 'unsaved' }]) }
      sent = true
      const result = await call(binding, 'voyage.record', action.input, action.key)
      need(id(result.id) && Number.isSafeInteger(result.seq))
      write(landed(action, result))
    } catch (e) {
      if (stopped(action)) return
      // Not sent this time. An unknown outcome stays unknown until its key is
      // looked up; otherwise the Engine was away, or the check couldn't be made.
      // A journal too long to check stays unchecked for good, and isn't tried again.
      if (!sent) return end([action, { reason: undefined, ...(before === 'unknown' ? { state: 'unknown' } : e instanceof Offline ? { state: 'held' }
        : { state: 'unchecked', ...(e instanceof Unreadable ? { final: true } : {}) }) }])
      if (e instanceof Offline) end([action, { state: 'held' }])
      // Answered elsewhere between the check and the send: the Engine's own check says so.
      // A return also meets an acceptance, or a corrected handback, recorded in between.
      // Refused, it can't reach the journal late, so it no longer counts as sent.
      else if (e instanceof Refusal) end([action, { tried: undefined, ...(e.code === 'already_superseded' || (action.input.kind === 'return' &&
        (e.code === 'already_accepted' || (e.code === 'bad_input' && e.field === 'body.handback'))) ? { state: 'stale' } : { state: 'refused', reason: e.code }) }])
      else end([action, { state: 'unknown' }])
    }
  }

  // The assignment a step's page offers: the one deciding the step.
  const answerable = (view, target) => view?.steps?.map(x => x.assignment).find(a => a?.entry === target)
  const serial = fn => (busy = busy.then(fn, fn))

  return {
    // The owner's request. One action per target at a time: a second press while
    // one is sending, held or unknown sends nothing and returns the first.
    // Accepting and sending back share their target, the assignment. One
    // recorded for an earlier handback, or for other words of the step, no longer holds it once a newer one is shown.
    act(raw, view) {
      const r = request(raw)
      const shownBack = answerable(view, r.target)?.handback?.entry
      const row = view?.steps?.find(s => s.assignment?.entry === r.target)
      const first = actions.find(a => a.target === r.target && !['refused', 'stale'].includes(a.state) &&
        !(a.state === 'recorded' && a.input.kind !== 'decision' && (a.handback !== shownBack || reworded(a, row))))
      if (first) return first.key
      need(view?.state === 'ready')
      // The decision as it was shown, so its card keeps its shape once answered.
      let input, shown, handback, step
      if (r.action === 'answer') {
        const d = view.decisions.find(x => x.entry === r.target)
        need(d && owner(d.waiting))
        need(!Number.isInteger(r.pick) || r.pick < d.options.length)
        // Without `pick` the answer is already as decision-text.cjs writes it, and an empty first line means no option.
        const resolution = Object.hasOwn(r, 'pick')
          ? decisionText.answer(d.options, r.pick === null ? '' : decisionText.split(d.options[r.pick])[0], r.answer) : r.answer.trimEnd()
        // Its plan's standing is of the moment, so it isn't kept.
        const { plan, ...asked } = d
        shown = asked
        input = fit({ voyage: view.voyage.slug, kind: 'decision', level: 'recorded', supersedes: d.entry, ...(r.plan ? { refs: [{ kind: 'url', id: r.plan }] } : {}),
          body: { question: d.question, status: 'resolved', resolution, source: SOURCE } })
      } else {
        const a = answerable(view, r.target)
        // Given out again since the page was drawn, or handed back again.
        const replaced = !a && view.earlier?.some(x => x.assignment?.entry === r.target && x.assignment.replaced)
        if (replaced || (a?.handback && r.handback !== a.handback.entry)) throw new Moved()
        // Only the owner's own press closes a result to them.
        need(a?.handback && !a.accepted?.own && !a.handback.returned && !(r.action === 'return' && a.final))
        if (r.action === 'accept' && row?.title) step = acceptance.asks(row)
        // The handback shown, kept here for an accept too, though its record names only the assignment.
        handback = a.handback.entry
        input = fit(r.action === 'accept'
          ? { voyage: view.voyage.slug, kind: 'acceptance', level: 'recorded',
              body: { assignment: a.entry, accepted_by: 'owner', judgment: r.judgment.trim() } }
          : { voyage: view.voyage.slug, kind: 'return', level: 'recorded',
              body: { assignment: a.entry, handback: a.handback.entry, reason: r.reason.trim() } })
      }
      permitted(input)
      // Written down, with its key, before anything is sent.
      // An earlier answer that was sent stays, to be looked up before this one goes.
      const kept = actions.filter(a => a.target !== r.target || (late(a) && (r.action === 'answer' || a.state === 'refused')))
      // The same words again go under the same key, so the Engine records them once even if the first send lands in between.
      const same = kept.find(a => a.target === r.target && JSON.stringify(a.input) === JSON.stringify(input))
      const next = kept.filter(a => a !== same)
      const action = { key: same?.key ?? 'desktop-' + randomUUID(), target: r.target, input, state: 'sending', at: new Date().toISOString(), ...(same ? { tried: true } : {}),
        ...(shown ? { shown } : {}), ...(handback ? { handback } : {}), ...(step ? { step } : {}) }
      // A write can fail once it is on disk. It is taken back, so an answer said to be unsaved isn't found there later.
      try { save([...next, action]) } catch { try { save(actions) } catch { unsaved = true } throw new Unsaved() }
      actions = [...next, action]
      prove(action)
      // Only one pressed here and now lets the work into the project, not one an older build kept.
      if (input.kind === 'acceptance') bring(action.key, input.voyage)
      changed()
      void serial(() => deliver(action))
      return action.key
    },
    // A write that failed, tried again once a poll, whether or not the Engine answers.
    keep() { if (unsaved) try { save(actions) } catch {} },
    // Held, unknown and unchecked actions go again once the Engine answers, each looked up first.
    // One whose journal is too long to check never can be, so it isn't.
    resume(view) {
      const sent = serial(async () => {
        for (const a of actions.filter(x => (['held', 'unknown', 'unchecked'].includes(x.state) && !x.final) || stopped(x))) await deliver(a)
      })
      return looking ??= sent.then(() => look(view)).finally(() => { looking = undefined })
    },
    idle: () => Promise.all([busy, looking]),
    // Whether this entry is a press made in this app, word for word, and what was on show at it. Any program on this
    // Mac can record as the owner.
    pressed: book.pressed,
    saw: book.saw,
    // Which steps of an approved plan the crew may start on, and that they may: from the step pressed on, or all of them.
    goes: book.goes,
    ins: book.ins,
    outs: book.outs,
    within: book.within,
    bring,
    leaveOut,
    go(key, step = null, again = false) { keep(['go', key, step, new Date().toISOString(), ...(again ? [true] : [])]) },
    blank,
    // Whether it was made in a build that would have told First mate.
    told: book.told,
    // What the renderer shows beside `view`, the journal read of one Voyage. Not recorded is never said
    // of a send that journal may hold, until it has been looked up.
    view(view) {
      const checking = (a, how = settling(a, view)) => a.tried && how && checked.get(a)?.how !== how
      const stands = a => stopped(a) || checking(a) ? 'unknown' : a.state
      return Object.fromEntries(actions.filter(a => a.input.voyage === view.voyage.slug).map(a => [a.target, {
        state: stands(a), kind: a.input.kind,
        // Nothing is being checked until the connection is back, and the card says so.
        ...(stands(a) === 'unknown' && view.lost === 'unreachable' ? { offline: true } : {}),
        said: { decision: a.input.body.resolution, acceptance: a.input.body.judgment, return: a.input.body.reason }[a.input.kind],
        ...(a.handback ? { handback: a.handback } : {}), ...(reworded(a, view.steps?.find(s => s.assignment?.entry === a.target)) ? { reworded: true } : {}), ...(a.input.refs ? { plan: a.input.refs[0].id } : {}),
        question: a.input.body.question, ...(a.reason ? { reason: a.reason } : {}), ...(a.final ? { final: true } : {}), ...(a.state === 'stale' ? { at: a.at } : {}), ...(a.shown ? { decision: a.shown } : {}),
      }]))
    },
  }
}

module.exports = { open, planOf, permitted, request, fit, call, SOURCE, Offline, Refusal, TooLong, Unsaved, Moved }
