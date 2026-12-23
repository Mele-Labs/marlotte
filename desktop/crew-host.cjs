'use strict'
// Hosts crew roles in the desktop (D3 plan H1 and H5): one supervisor per
// role, each with its own claim, token file, worktree and child, all on the
// owner's normal Claude login (H3, "Using your Claude login").
//
// The renderer names a role and an action, and the owner's words or answer.
// It supplies no path, op, caller or input. Engine reads go through the
// pinned CLI copy as app:observer. Desktop IPC requires the main process
// hosting adapter for claims and Resume. Only standalone callers of open()
// can use the legacy CLI claim path. This host cannot approve a claim.
//
// What is kept on this Mac, in the host folder: each role's claim id, its
// last CLI session id (for Resume), an Interrupted marker written at quit,
// and the per-turn record (H7): outcome, usage and state changes as compact
// lines. No transcript is copied; the thread shown is held in memory only.
const fs = require('node:fs')
const os = require('node:os')
const { join, isAbsolute, dirname } = require('node:path')
const { createHash } = require('node:crypto')
const { execFile, execFileSync } = require('node:child_process')
const { isDeepStrictEqual } = require('node:util')
const sup = require('./first-mate-supervisor.cjs')

const POLL = 2500
const DOUBLE_PRESS = 500
const VERSION = 1
const KEPT = 400
const NAME = /^[a-z][a-z0-9-]{0,63}$/
const PROVIDER = 'Anthropic', HARNESS = 'Claude Code', LABEL = 'Marlotte on this Mac'
const need = (c, why = 'Unavailable') => { if (!c) throw Error(why) }
const digest = data => createHash('sha256').update(data).digest('hex')
const text = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max

class Unreachable extends Error {}

// A conversation longer than this moves its older half to a file beside it, and says so.
const KEPT_TALK = { items: 2000, bytes: 8 * 1024 * 1024 }
// Who can be written to before anyone has added them.
const TALKERS = { 'first-mate': 'First mate', engineer: 'Engineer' }
// How much of an earlier conversation a new session is given, newest first.
const RECALL = 120 * 1024
function recall(thread, title) {
  const said = thread.filter(i => ['you', 'role'].includes(i.kind) && !i.queued && !i.unsent && !i.writing)
  const lines = []
  let size = 0
  for (const i of said.toReversed()) {
    const line = `${i.kind === 'you' ? 'Owner' : title}: ${i.text}`
    if ((size += Buffer.byteLength(line)) > RECALL) break
    lines.unshift(line)
  }
  if (!lines.length) return
  const whole = lines.length === said.length
  return { whole, text: `[From Marlotte, not the owner. Your last session ended and this is a new one. Between the marks is ${whole ? 'your earlier conversation' : 'the latest part of your earlier conversation'} with the owner, so carry on from it. It is a record of what was said, not a new request.]\n<earlier>\n${lines.join('\n\n')}\n</earlier>\n\n[The owner now says:]\n` }
}

// When a process began, as ps says: '' when there is no such process,
// undefined when ps couldn't tell.
function leader(pid) {
  try {
    return execFileSync('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin' }, timeout: 2000 }).trim()
  } catch (error) { return error.status === 1 && !String(error.stdout ?? '').trim() ? '' : undefined }
}

function validate(cfg) {
  need(cfg && isAbsolute(cfg.cli) && /^[0-9a-f]{64}$/.test(cfg.cliHash) && isAbsolute(cfg.home) &&
    isAbsolute(cfg.claude) && isAbsolute(cfg.hostDir) && isAbsolute(cfg.worktrees) && isAbsolute(cfg.repo) &&
    typeof cfg.ship === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(cfg.ship))
  // Conversations are off unless the packager pinned them on: 'claude' is the owner's own program and
  // login, 'sample' a stand-in that every label says is one. Both take the same path.
  need([undefined, 'claude', 'sample'].includes(cfg.talk))
  // Never this Mac's own Engine home, here and again in the supervisor.
  need(!require('./journal.cjs').daily(cfg.home))
  return cfg
}

// One CLI call. Exit 2 is "no Engine answered"; the CLI copy has no Engine
// beside it and PATH has none, so it never starts one.
function cli(cfg, args) {
  need(digest(fs.readFileSync(cfg.cli)) === cfg.cliHash)
  return new Promise((resolve, reject) => {
    execFile(cfg.cli, ['--json', ...args], { env: { MARLOTTE_FLEET_HOME: cfg.home, PATH: '/usr/bin:/bin' }, timeout: 10000, maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error && error.code === 2) return reject(new Unreachable())
        let reply
        try { reply = JSON.parse(stdout) } catch { return reject(error ?? Error('Unavailable')) }
        resolve(reply)
      })
  })
}

// What the rail and the page say about a role, from the supervisor and the
// roster. Pure, so the tests can walk every case.
//   status: nobody | stopped | starting | working | stopping | idle | waiting
//     | didnt-start | lost | may-still-run | not-held | held | given | engine
//     | interrupted | claim | checking | released | ended
//   notice: claim | not-held | held | given | released | ended | engine
//     | didnt-start | not-resumed | may-still-run | lost | interrupted
// `standing` is what the host's roster reads add to the session's own check.
// checking is progress, so it is a status and never a notice.
function present(r, listed, standing) {
  const s = r.sup
  const state = s ? s.state : 'stopped'
  const identity = s ? s.identity : null
  const running = s && ['starting', 'idle', 'working', 'waiting-on-owner', 'stopping'].includes(state)
  // Main is still preparing or launching: there is no process to describe yet.
  if (r.preparing && !r.unavailable && state === 'stopped')
    return { status: 'starting', notice: undefined, composer: 'starting', busy: false, running: false }
  const ours = r.claim && listed && Array.isArray(listed.claims) && listed.claims.some(c => c && c.claim === r.claim)
  let notice
  if (r.unavailable && !running && !r.sup?.pid && s?.reason !== 'may_still_be_running') notice = 'engine'
  else if (r.resumeBlocked && !running) notice = 'may-still-run'
  else if (r.interrupted && !running) notice = 'interrupted'
  else if (state === 'failed' && s.reason === 'may_still_be_running' && !r.settled) notice = 'may-still-run'
  else if (state === 'lost') notice = 'lost'
  else if (state === 'refused' && s.reason === 'resume-changed') notice = 'not-resumed'
  else if (state === 'failed' || state === 'refused') notice = 'didnt-start'
  else if (running) {
    // Only while the session runs: once it has ended, confirmed, the page
    // offers Resume or a new session instead. A claim made while this child
    // runs is for its next start.
    if (r.rebind && ours) notice = 'claim'
    else if (identity === 'not-bound' && ours) notice = 'claim'
    else if (standing) notice = standing === 'checking' ? undefined : standing
    else if (identity === 'not-bound') notice = 'not-held'
    else if (identity === 'held') notice = 'held'
    else if (identity === 'given-away') notice = 'given'
    else if (identity === 'engine-not-reached') notice = 'engine'
  }
  let status
  if (state === 'waiting-on-owner' || r.answering) status = 'waiting'
  else if (state === 'starting' || state === 'working' || state === 'stopping') status = state
  else if (notice === 'claim') status = 'waiting'
  else if (notice) status = { 'not-held': 'not-held', held: 'held', given: 'given', released: 'released', ended: 'ended', engine: 'engine', 'didnt-start': 'didnt-start',
    'not-resumed': 'didnt-start', 'may-still-run': 'may-still-run', lost: 'lost', interrupted: 'interrupted' }[notice]
  else if (state === 'idle') status = standing === 'checking' ? 'checking' : 'idle'
  else if (r.ended || r.session) status = 'stopped'
  else status = listed && listed.holder ? 'held' : 'nobody'
  if (!notice && status === 'held') notice = 'held'
  // Until the session's hold is known, a message has no certain recipient. A
  // claim still waiting, or an Engine that can't be reached, leaves it local.
  const unresolved = running && standing === 'checking' && notice !== 'claim'
  // This session answers for itself and not for the role.
  const local = running && !unresolved && (identity !== 'bound' || !!standing)
  // The composer: open whenever the session runs, is ready and has a known recipient.
  const reason = state === 'idle' && !r.answering ? (unresolved ? 'checking' : undefined)
    : running ? (state === 'starting' ? 'starting' : state === 'stopping' ? 'stopping' : 'busy')
    : status === 'nobody' ? 'nobody' : notice === 'may-still-run' ? 'may-still-run' : status === 'didnt-start' ? 'didnt-start'
    : notice === 'lost' ? 'lost' : notice === 'interrupted' ? 'interrupted' : 'stopped'
  const busy = ['starting', 'working', 'waiting-on-owner'].includes(state) || !!r.answering
  return { status, notice, composer: reason, busy, running: !!running, ...(local ? { local } : {}) }
}

function open(cfg, options = {}) {
  validate(cfg)
  const o = { poll: POLL, now: () => new Date(), supervisor: sup.supervisor, exec: args => cli(cfg, args),
    git: '/usr/bin/git', changed: () => {}, kill: process.kill, leader, ...options }
  const roles = new Map()
  let roster = { state: 'loading', list: [] }, timer, closed = false, notify
  const starts = new Set()
  const hosted = cfg.requiresHosted === true || o.hosting !== undefined
  const endings = new Set()
  const iso = () => o.now().toISOString()
  const storage = cfg.crewStorageId === undefined ? undefined : () => require('./crew-state.cjs').verify(cfg)
  const file = (role, ext) => {
    storage?.()
    return join(cfg.hostDir, `${role}.${ext}`)
  }
  if (storage) storage()
  else {
    fs.mkdirSync(cfg.hostDir, { recursive: true, mode: 0o700 })
    fs.mkdirSync(cfg.worktrees, { recursive: true, mode: 0o700 })
  }

  const records = require('./private-files.cjs')
  function readJson(f) { try { return records.readJson(f) } catch { return undefined } }
  const writeJson = records.writeJson
  // H7: one compact line per turn outcome and state change. Never text.
  function record(e) {
    try {
      storage?.()
      records.append(join(cfg.hostDir, 'crew-events.jsonl'), { at: iso(), ...e })
    } catch { /* the record is best effort */ }
  }
  // Only main can ask for a review. Pin both running sessions across
  // confirmation and opening. A replacement must get its own confirmation.
  const reviewTurns = o.hosting?.offline?.mode === 'turns' ? o.hosting.offline : undefined
  // Protocol compatibility does not make the local test actor a provider.
  // Keep synthetic claims distinct in the roster, receipts and checkpoints.
  const talk = o.hosting?.talk
  const simulated = !!o.hosting?.offline || talk === 'sample'
  const providerBlocked = o.hosting?.providerBlocked === true
  const origin = simulated ? { provider: 'Synthetic', harness: 'Offline test', label: LABEL }
    : { provider: PROVIDER, harness: HARNESS, label: LABEL }
  function reportDraft(r, s, failure, body) {
    if (closed || r.sup !== s || r.stopping || r.hosted?.invalid) return
    if (failure === 'draft') push(r, { kind: 'role', text: body })
    else push(r, { kind: 'event', event: failure === 'too-large' ? 'draft-too-large' : failure === 'unsent' ? 'draft-unsent' : 'draft-unknown', live: true })
    changed()
  }
  // Observer updates can arrive before the supervisor's next identity
  // check. A missing or ambiguous seat cannot route another review turn.
  function listedHolder(name, id, binding, epoch) {
    if (roster.state !== 'ready' || !id) return false
    const rows = roster.list.filter(x => x.name === name)
    return rows.length === 1 && rows[0].id === id &&
      rows[0].holder?.binding === binding && rows[0].holder.epoch === epoch &&
      roles.get(name)?.sup?.matchesHolder?.(rows[0].holder, id) === true
  }
  function reviewRole(name) {
    const rows = roster.list.filter(x => x.name === name)
    const r = roles.get(name), h = r?.hosted, s = r?.sup
    need(roster.state === 'ready' && rows.length === 1 && h?.holder)
    const { binding, epoch } = h.holder
    const { id } = rows[0]
    const ready = () => !closed && !r.stopping && !r.unavailable && !r.answering &&
      r.hosted === h && h.active && !h.invalid && r.sup === s && s.identity === 'bound' &&
      s.state === 'idle' && h.holder?.binding === binding && h.holder.epoch === epoch &&
      listedHolder(name, id, binding, epoch)
    need(ready())
    return { name, id, binding, epoch, ready, async request(thread, valid) {
      need(name === 'first-mate' && /^th_[0-9A-HJKMNP-TV-Z]{26}$/.test(thread))
      const send = async () => {
        if (!ready() || !valid()) return false
        const bound = () => ready() && valid()
        const out = reviewTurns
          ? await reviewTurns.turn(thread).start((text, receive) => s.send(text, bound, receive), (status, body) => reportDraft(r, s, status, body))
          : await s.send('Ask Engineer to review your current change. Post one request to Engine thread ' +
          thread + ' with the intended outcome, exact revision or diff, and checks run. ' +
          'Request findings only. Do not grant access, merge, push, or publish.', bound)
        if (!out.ok) return false
        push(r, { kind: 'event', event: 'review-request' })
        changed()
        return true
      }
      const sent = (r.queue ?? Promise.resolve()).then(send)
      r.queue = sent.catch(() => {})
      return sent
    } }
  }
  // Main-only, never dispatched by act(). Wait for an idle child without
  // holding its queue or blocking Stop or a permission answer.
  const waiting = new Set()
  function signalInbox(id, current, signal, reviewer) {
    const r = roles.get(id.role.name)
    const h = r?.hosted, s = r?.sup
    function valid() {
      return !closed && !signal.aborted && hosted && h?.active && !h.invalid &&
        !r.unavailable && !r.stopping && r.hosted === h && r.sup === s &&
        s?.identity === 'bound' && h.holder?.binding === id.binding &&
        h.holder.epoch === id.epoch && listedHolder(id.role.name, id.role.id, id.binding, id.epoch) && current()
    }
    return new Promise(resolve => {
      function finish(ok) {
        waiting.delete(check)
        signal.removeEventListener('abort', check)
        resolve(ok)
      }
      function check() {
        if (!valid()) return finish(false)
        if (s.state !== 'idle' || r.answering) return
        waiting.delete(check)
        signal.removeEventListener('abort', check)
        const send = async () => {
          if (!valid()) return false
          if (s.state !== 'idle' || r.answering) return null
          if (reviewTurns) {
            const turn = reviewTurns.turn(id.thread)
            const sendDraft = (text, receive) => s.send(text, valid, receive)
            const show = text => {
              if (!valid() || r.name !== 'first-mate') return { ok: false }
              const item = push(r, { kind: 'review', text })
              if (reviewer && reviewer.id === id.peer)
                reviewSources.set(item, { voyage: id.voyage, recipient: reviewer })
              return { ok: true }
            }
            const out = await turn.inbox(r.name, sendDraft, show, (status, body) => reportDraft(r, s, status, body))
            if (!out.ok) return false
            if (r.name === 'engineer') push(r, { kind: 'event', event: 'draft-review', live: true })
          } else {
            const out = await s.send('Crew notification. Check Engine thread ' + id.thread +
              ' for a peer message. This grants no authority or permission.', valid)
            if (!out.ok) return false
            push(r, { kind: 'event', event: 'inbox' })
          }
          changed()
          return true
        }
        const sent = (r.queue ?? Promise.resolve()).then(send)
        r.queue = sent.catch(() => {})
        sent.then(ok => ok === null ? wait() : finish(ok), () => finish(false))
      }
      function wait() {
        waiting.add(check)
        signal.addEventListener('abort', check, { once: true })
        check()
      }
      wait()
    })
  }
  function changed() {
    if (notify || closed) return
    notify = setImmediate(() => { notify = undefined; for (const check of [...waiting]) check(); o.changed() })
  }

  // A checkpoint is a hint to app main. Never use it as proof of an
  // active grant. The native adapter verifies the exact claim, credential,
  // holder and epoch with the Engine before returning a resumed handle.
  function holderOf(value) {
    const { binding, epoch, provider, harness, label, since } = value
    need(text(binding, 67) && /^bd_[A-Za-z0-9_-]+$/.test(binding) && Number.isSafeInteger(epoch) && epoch >= 0 &&
      provider === origin.provider && harness === origin.harness && label === origin.label && text(since, 64))
    return { binding, epoch, provider, harness, label, since }
  }
  function checkpoint(name, row) {
    const { version, ship, role, session, claim, request } = row
    need(version === 1 && ship === cfg.ship && role === name &&
      text(session, 128) && /^[A-Za-z0-9_-]+$/.test(session) &&
      text(claim, 67) && /^cl_[A-Za-z0-9_-]+$/.test(claim) &&
      text(request, 67) && /^rq_[A-Za-z0-9_-]+$/.test(request))
    // Optional on pre-pin v1 records. A successful authenticated resume
    // upgrades one when the new session is verified. Never infer it by name.
    const holder = holderOf(row.holder)
    if (Object.hasOwn(row.holder, 'roleId')) {
      need(typeof row.holder.roleId === 'string' && /^cr_[A-Za-z0-9_-]{1,64}$/.test(row.holder.roleId))
      holder.roleId = row.holder.roleId
    }
    return { version, ship, role, session, claim, request, holder }
  }
  function privateFolder() {
    storage?.()
    const st = fs.lstatSync(cfg.hostDir)
    need(st.isDirectory() && fs.realpathSync(cfg.hostDir) === cfg.hostDir &&
      st.uid === process.getuid() && (st.mode & 0o7777) === 0o700)
  }
  function savedSession(name) {
    if (!hosted) {
      const row = readJson(file(name, 'session.json'))
      return row && Object.keys(row).length === 1 && typeof row.session === 'string' ? row : undefined
    }
    const path = file(name, 'hosted-session.json')
    privateFolder()
    const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants
    let fd
    try { fd = fs.openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK) }
    catch (e) { if (e.code === 'ENOENT') return; throw e }
    try {
      const st = fs.fstatSync(fd)
      need(st.isFile() && st.nlink === 1 && st.uid === process.getuid() &&
        (st.mode & 0o7777) === 0o600 && st.size > 0 && st.size <= 4096)
      const data = Buffer.alloc(st.size + 1)
      need(fs.readSync(fd, data) === st.size)
      return checkpoint(name, JSON.parse(data.toString('utf8', 0, st.size)))
    } finally { fs.closeSync(fd) }
  }
  function remember(r, h) {
    if (r.hosted !== h || !h.active || h.invalid || !h.session || !h.holder || h.saved) return
    const row = checkpoint(r.name, { version: 1, ship: cfg.ship, role: r.name, session: h.session,
      claim: h.claim, request: h.request, holder: { ...h.holder, roleId: h.roleId } })
    privateFolder()
    writeJson(file(r.name, 'hosted-session.json'), row)
    h.saved = true
    r.saved = row
    r.session = row.session
    changed()
  }

  function role(name) {
    let r = roles.get(name)
    if (!r) {
      const claim = !hosted && readJson(file(name, 'claim.json'))
      let session, invalid = false
      try { session = savedSession(name) } catch { invalid = true }
      const interrupted = readJson(file(name, 'interrupted.json'))
      r = { name, thread: restored(name), uses: new Map(), since: iso(), claim: claim && typeof claim.claim === 'string' ? claim.claim : undefined,
        session: session && typeof session.session === 'string' ? session.session : undefined,
        interrupted: interrupted && typeof interrupted.at === 'string' ? interrupted : undefined }
      if (hosted) { r.saved = session; r.unavailable = invalid || typeof o.hosting?.prepare !== 'function' }
      // A conversation from before this opening: its text was never kept here,
      // and when it was last active isn't known, so neither is made up.
      r.earlier = !!r.session && !r.thread.length
      if (r.interrupted) r.since = r.interrupted.at
      else if (r.earlier) r.since = undefined
      roles.set(name, r)
    }
    return r
  }
  const listed = name => roster.list.find(x => x.name === name)
  const title = name => listed(name)?.title ?? (talk && TALKERS[name]) ?? name
  // The thread keeps its last KEPT items, but never drops a card still open:
  // one waiting on the owner, or an answer whose outcome isn't known yet.
  const held = i => i.kind === 'card' && ['waiting', 'allowing', 'denying', 'sent'].includes(i.state)
  function push(r, item) {
    const line = { at: iso(), ...item }
    // What is still waiting to be sent stays last.
    const waits = line.queued ? -1 : r.thread.findIndex(i => i.queued)
    r.thread.splice(waits < 0 ? r.thread.length : waits, 0, line)
    for (let i = 0; !talk && r.thread.length > KEPT && i < r.thread.length;) held(r.thread[i]) ? i++ : r.thread.splice(i, 1)
    return line
  }
  const cards = r => r.thread.filter(i => i.kind === 'card')
  // A card has the host's own id, unique for the life of this host, and the
  // run it came from; the CLI's request id is used only toward that run.
  let seq = 0
  const card = (r, id) => cards(r).find(c => c.id === id)
  const asked = (r, request) => cards(r).find(c => c.request === request && c.run === r.run)
  // Each tool use id this run has seen, and how often as a tool use and as a
  // request, kept for the whole run: the thread drops old items, these never.
  function use(r, id, as) {
    const u = r.uses.get(id) ?? { tool: 0, card: 0 }
    u[as] += 1
    r.uses.set(id, u)
  }
  const reused = (r, id) => { const u = r.uses.get(id); return !!u && (u.tool > 1 || u.card > 1) }

  // The role's worktree, made once under the host's worktrees folder from the
  // main checkout, with .marlotte/crew linked to the checkout's own.
  function worktree(name) {
    const dir = join(cfg.worktrees, name)
    if (!fs.existsSync(dir)) {
      const env = { PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1' }
      require('node:child_process').execFileSync(o.git, ['-C', cfg.repo, 'worktree', 'add', '-q', '--detach', dir], { env, stdio: 'ignore' })
      const crew = join(cfg.repo, '.marlotte', 'crew')
      if (fs.existsSync(crew) && !fs.existsSync(join(dir, '.marlotte', 'crew'))) {
        fs.mkdirSync(join(dir, '.marlotte'), { recursive: true })
        fs.symlinkSync(crew, join(dir, '.marlotte', 'crew'))
      }
    }
    if (storage) require('./crew-state.cjs').checkTree(o.git, cfg.repo, dir)
    return dir
  }

  async function claim(r) {
    const reply = await o.exec(['crew', 'claim', '--ship', cfg.ship, '--role', r.name, '--provider', PROVIDER, '--harness', HARNESS, '--label', LABEL])
    need(reply && reply.ok === true && reply.result && /^cl_[A-Za-z0-9_-]{1,64}$/.test(reply.result.claim))
    r.claim = reply.result.claim
    writeJson(file(r.name, 'claim.json'), { claim: r.claim, at: iso() })
    // A new claim is a new token: the next start gets a supervisor for it.
    // The current one keeps its child, and its end, until both are settled.
    if (r.sup) r.rebind = true
    claimed(r)
  }

  function verify({ bindingFile }) {
    return o.exec(['call', 'crew.roles', '--op-version', String(VERSION), '--binding', bindingFile, '--input', JSON.stringify({ scope: { ship: cfg.ship } })])
  }

  // Main-process only. prepare durably registers the launch before publishing
  // a binding, or verifies an existing grant. A fresh handle belongs to one
  // process, even on Resume. Only the trusted adapter may show a comparison.
  function unavailable(r) {
    r.unavailable = true
    record({ role: r.name, kind: 'hosting-unavailable' })
    changed()
    return { refused: 'hosting-unavailable' }
  }
  // A comparison gate must take effect in this turn, before any other
  // gesture can run. Only a synchronous true acknowledges the transition.
  function gate(result) {
    if (result === true) return
    Promise.resolve(result).catch(() => {})
    throw Error('Unavailable')
  }
  function invalidate(r) {
    const h = r.hosted
    if (!h || h.invalid) return
    h.invalid = true
    h.reviews?.pending?.abort()
    try { gate(h.handle.invalidate()) } catch { h.uncertain = true; unavailable(r) }
  }
  // Only main receives process identity. Null requires positive evidence
  // that no child was created. Never infer that from a late or missing PID.
  function register(r, pid) {
    const h = r.hosted
    if (!h || h.uncertain || h.registration) return false
    // Keep Stop and Quit synchronous up to invalidation while native main
    // records the child. A timeout is uncertain, never an unused launch.
    h.registration = (async () => {
      let timer
      try {
        need(pid === null || (Number.isSafeInteger(pid) && pid > 1))
        if (pid !== null) r.group = { pgid: pid, born: o.leader(pid) }
        const deadline = new Promise(resolve => { timer = setTimeout(() => resolve(false), o.registrationTimeout ?? 5000) })
        need(await Promise.race([h.handle.recordProcess(pid), deadline]) === true)
        need(r.hosted === h)
        h.recorded = true
        h.pid = pid
        return true
      } catch {
        h.uncertain = true
        if (r.hosted === h) { invalidate(r); unavailable(r) }
        return false
      } finally { clearTimeout(timer) }
    })()
    return h.registration
  }
  function unused(r) {
    if (r.hosted && !r.hosted.registration) register(r, null)
    return finish(r)
  }
  function finish(r) {
    const h = r.hosted
    if (!h || h.ending) return h?.ending
    invalidate(r)
    if (h.uncertain) return
    if (!h.registration) return unavailable(r)
    h.ending = h.registration.then(async registered => {
      if (!registered || h.uncertain || r.hosted !== h) return
      const result = await h.handle.finish()
      need(result.claim === h.claim && result.request === h.request &&
        ['allowed', 'withdrawn', 'declined', 'expired', 'superseded'].includes(result.state) &&
        typeof result.receipt === 'string' && /^rc_[A-Za-z0-9_-]{1,64}$/.test(result.receipt))
      r.hosted = undefined
      r.claim = undefined
      record({ role: r.name, kind: 'hosting-ended', state: result.state })
      changed()
    }).catch(() => unavailable(r))
    endings.add(h.ending)
    h.ending.then(() => endings.delete(h.ending))
    return h.ending
  }
  function abortStart(r, s) {
    invalidate(r)
    unavailable(r)
    try { Promise.resolve(s.stop()).catch(() => unavailable(r)) } catch { /* retain until confirmed */ }
    return { refused: 'hosting-unavailable' }
  }
  function supervise(r, dir) {
    const s = o.supervisor({
      role: r.name, ship: cfg.ship, binary: cfg.claude, path: cfg.path ?? '/usr/bin:/bin', login: 'shared',
      bindingFile: join(cfg.home, 'bindings', `${r.claim}.token`), worktree: dir, hostDir: cfg.hostDir, fleetHome: cfg.home,
      verify, ...(o.supervisorOptions ?? {}),
      protectedRoots: storage && (() => {
        const paths = storage()
        require('./crew-state.cjs').checkTree(o.git, cfg.repo, dir)
        return paths
      }),
      offline: o.hosting?.offline,
      ...(talk ? { talk: require('./goal.cjs').instructions(r.name, title(r.name)) } : {}),
      // The app may run with a home of its own. The login is in the owner's.
      ...(talk === 'claude' ? { env: { ...process.env, HOME: os.userInfo().homedir, USER: os.userInfo().username, LOGNAME: os.userInfo().username } } : {}),
      checkLaunch: hosted ? o.hosting?.checkLaunch : undefined,
      hostedClaim: hosted ? r.claim : undefined,
      expectedBinding: r.hosted?.expected,
      expectedRoleId: r.hosted?.roleId,
      preparedStamp: r.hosted?.preparedStamp,
      resumeCurrent: hosted ? (id, holder) => {
        const h = r.hosted, seat = listed(r.name)
        if (closed || r.cancelStart || r.sup !== s || !h || h.invalid ||
            roster.state !== 'ready' || seat?.id !== id || (h.roleId && h.roleId !== id)) return false
        if (!holder) return !h.expected && !!h.roleId
        const saved = r.saved?.holder
        return !!saved && seat.holder?.binding === holder.binding && seat.holder.epoch === holder.epoch &&
          ['binding','epoch','provider','harness','label','since'].every(k => saved[k] === holder[k])
      } : undefined,
      onVerified: hosted ? (holder, roleId) => {
        const h = r.hosted
        if (r.sup !== s || !h?.active || h.invalid) return
        try {
          need(typeof roleId === 'string' && /^cr_[A-Za-z0-9_-]{1,64}$/.test(roleId) && (!h.roleId || h.roleId === roleId))
          h.roleId = roleId
          h.holder = holderOf(holder)
          h.handle.verified?.(h.holder)
          remember(r, h)
        }
        catch { abortStart(r, s); throw Error('Unavailable') }
      } : undefined,
      registerChild: hosted ? pid => r.sup === s && register(r, pid) : undefined,
      onProcess: phase => {
        if (r.sup !== s || !r.hosted) return
        const h = r.hosted
        if (phase === 'unused') return register(r, null)
        if (phase === 'exit') return invalidate(r)
        if (phase !== 'spawn' || closed || h.invalid || h.active) return
        if (!h.recorded || !h.pid || h.pid !== s.pid) { invalidate(r); unavailable(r); return false }
        h.active = true
        try {
          gate(h.handle.activate())
          if (h.fresh) {
            fs.rmSync(file(r.name, 'hosted-session.json'), { force: true })
            records.syncFolder(cfg.hostDir)
            r.saved = undefined
            r.session = undefined
            r.earlier = false
          }
          return true
        } catch { invalidate(r); unavailable(r); return false }
      },
      onEvent: (e,topic) => { if (r.sup === s) event(r, e, topic) },
    })
    r.sup = s
    r.tenure = r.lost = r.disputed = undefined
    r.conversation = (r.conversation ?? 0) + 1
    return s
  }

  // A turn's own token counts, named for the window. The provider's cost stays
  // out. Neither the context in use nor its limit is reported here, and a
  // turn's totals are not the context in use, so both are left off.
  function counts(u) {
    const out = {}
    for (const [name, key] of [['input', 'input_tokens'], ['output', 'output_tokens'],
      ['cacheRead', 'cache_read_input_tokens'], ['cacheWrite', 'cache_creation_input_tokens']]) {
      if (Number.isSafeInteger(u?.[key]) && u[key] >= 0) out[name] = u[key]
    }
    return Object.keys(out).length ? out : undefined
  }

  // What this host has observed of a role since it opened, across every run and
  // session: absent until there is something to count, and kept in memory only.
  // `incomplete` says something was missed, so the totals are what was reported
  // and no more. Nothing clears it.
  const measured = r => r.measures ??= { turns: 0, failed: 0, interrupted: 0, permissions: 0, incomplete: false }
  function tally(r, e) {
    const m = measured(r)
    m.turns += 1
    if (e.outcome === 'failed' || e.outcome === 'interrupted') m[e.outcome] += 1
    // Before its session began, a result can't be tied to this run's work: its
    // tokens are left out.
    const used = e.beforeInit ? {} : counts(e.usage) ?? {}
    if (used.input === undefined || used.output === undefined) m.incomplete = true
    for (const [name, n] of Object.entries(used)) {
      const sum = (m[name] ?? 0) + n
      if (Number.isSafeInteger(sum)) m[name] = sum
      else m.incomplete = true
    }
  }

  function event(r, e, topic) {
    const now = iso()
    switch (e.kind) {
      case 'identity':
        // Verification may see approval, or the end of a binding, before the
        // next observer poll. The roster read before it can't say who holds it,
        // nor can one read before a first verdict say a request is gone.
        if (e.identity === 'bound') { r.disputed = false; holds(r, listed(r.name)) }
        if (e.identity === 'given-away') r.lost = r.hosted?.holder ?? r.hosted?.expected ?? r.tenure
        if (e.identity === 'given-away' || (e.identity === 'not-bound' && r.awaiting) || (e.identity === 'bound' && r.sup?.matchesHolder?.(listed(r.name)?.holder, listed(r.name)?.id) === false)) reread(r)
        if (r.hosted && e.identity !== 'bound') {
          const h = r.hosted
          h.reviews?.pending?.abort()
          h.holder = h.reviews = undefined
          if (!h.invalid && h.handle.unverified) {
            try { gate(h.handle.unverified()) }
            catch { invalidate(r); unavailable(r) }
          }
        }
        break
      case 'state':
        if (['stopping', 'refused', 'failed'].includes(e.state)) invalidate(r)
        r.since = now
        record({ role: r.name, kind: 'state', state: e.state, ...(e.reason ? { reason: e.reason } : {}) })
        break
      case 'init':
        if (hosted && (!r.hosted?.active || r.hosted.invalid || r.unavailable)) break
        // Kept for Resume only when it is the session asked for, in the mode
        // that sends every permission here; the protocol refuses the rest.
        if (hosted && e.mode === 'default' && (!r.resume || e.session === r.resume)) {
          try {
            const h = r.hosted
            need(!h.session || h.session === e.session)
            h.session = e.session
            remember(r, h)
          } catch { abortStart(r, r.sup) }
        } else if (e.mode === 'default' && (!r.resume || e.session === r.resume) && r.session !== e.session) {
          r.session = e.session
          writeJson(file(r.name, 'session.json'), { session: e.session })
        }
        break
      case 'assistant':
        if (e.blocks.some(b => b.kind === 'text')) r.thread = r.thread.filter(i => !i.writing)
        for (const b of e.blocks) {
          if (b.kind === 'text' && b.text.trim()) push(r, { kind: 'role', text: b.text, ...(topic ? {topic} : {}) })
          if (b.kind !== 'tool') continue
          if (b.use) use(r, b.use, 'tool')
          push(r, { kind: 'tool', name: b.name, subject: b.preview, running: true, ...(b.use ? { use: b.use, run: r.run } : {}) })
        }
        break
      // A reply as it is written. The finished message takes its place.
      case 'delta': {
        if (!talk) return
        const last = r.thread.find(i => i.writing)
        if (last) last.text += e.text
        else if (e.text.trim()) push(r, { kind: 'role', text: e.text, writing: true })
        r.painting ??= setTimeout(() => { r.painting = undefined; changed() }, 60)
        return
      }
      case 'user':
        // An allow is confirmed only by the result of its own tool use, and
        // only when that result says plainly it is no error; anything else,
        // a missing or malformed is_error included, leaves it unknown.
        for (const b of e.blocks) {
          if (b.kind !== 'tool-result') continue
          const tool = b.use ? r.thread.find(i => i.kind === 'tool' && i.running && i.use === b.use && i.run === r.run)
            : r.thread.find(i => i.kind === 'tool' && i.running)
          if (tool) tool.running = false
          const c = b.use && cards(r).find(c => c.state === 'sent' && c.use === b.use && c.run === r.run)
          // A use id this run gave to more than one request or tool use can't
          // say whose result this is: the allow stays unconfirmed.
          if (c) c.state = b.error === false && !reused(r, b.use) ? 'allowed' : 'unknown'
        }
        break
      case 'permission': {
        // A use id already asked about in this run can't tie an outcome to
        // this request: it can be denied, never allowed.
        const unclear = e.unclear ?? (e.use && r.uses.get(e.use)?.card ? 'use' : undefined)
        if (e.use) use(r, e.use, 'card')
        measured(r).permissions += 1
        push(r, { kind: 'card', id: `c${++seq}`, request: e.id, run: r.run, ...(e.use ? { use: e.use } : {}), tool: e.tool,
          fields: e.fields.map(f => ({ ...f })), ...(e.reason ? { reason: e.reason } : {}), ...(unclear ? { unclear } : {}), state: 'waiting' })
        break
      }
      case 'stale':
        for (const id of e.ids) {
          const c = asked(r, id)
          if (c && c.state === 'waiting') c.state = 'withdrawn'
        }
        break
      case 'refused':
        // Nothing after a refusal is read, so a turn's result may be missed.
        measured(r).incomplete = true
        // In isolated mode a malformed or out-of-turn result is a terminal refusal.
        if (e.reason === 'terminal') r.usage = undefined
        // A request asked again is changed only while it waits; an answer
        // already sent or settled keeps its history, and the end that follows
        // leaves a sent allow unknown.
        if (e.reason === 'duplicate-permission' && e.id) {
          const c = asked(r, e.id)
          if (c && c.state === 'waiting') c.state = 'changed'
        }
        break
      case 'result':
        tally(r, e)
        for (const i of r.thread) if (i.kind === 'tool') i.running = false
        // The turn ended without the allowed use's own result.
        for (const c of cards(r)) if (c.state === 'sent') c.state = 'unknown'
        // The last completed turn's counts, whole: one that reported none
        // leaves none. A failed or interrupted turn didn't complete.
        if (e.outcome === 'done' && !e.beforeInit) r.usage = counts(e.usage)
        record({ role: r.name, kind: 'turn', outcome: e.outcome, ...(e.duration !== undefined ? { duration_ms: e.duration } : {}),
          ...(e.usage ? { usage: e.usage } : {}) })
        if (talk) turned(r, e.outcome)
        break
      case 'unsupported':
        // A result that couldn't be read may have completed a turn, so the
        // counts held may no longer be the last one's.
        if (e.type === 'result') r.usage = undefined
        // A line that couldn't be parsed at all may have been a result too.
        if (e.type === 'result' || e.reason === 'malformed' || e.reason === 'not-object') measured(r).incomplete = true
        break
      case 'ended':
        // A turn that never gave its result, or a process that may still run.
        if (e.outcome === 'unknown' || e.may_still_be_running) measured(r).incomplete = true
        invalidate(r)
        if (e.may_still_be_running === false) void finish(r)
        r.ended = { how: e.how, at: now }
        for (const c of cards(r)) {
          if (c.state === 'waiting' || c.state === 'allowing' || c.state === 'denying') c.state = 'withdrawn'
          if (c.state === 'sent') c.state = 'unknown'
        }
        for (const i of r.thread) if (i.kind === 'tool') i.running = false
        if (talk) turned(r, r.stopping ? 'interrupted' : 'ended')
        // A conversation nobody began has nothing to stop.
        if (r.stopping && (!talk || r.thread.some(lasting))) push(r, { kind: 'event', event: e.may_still_be_running ? 'pressed-stop' : 'stopped-by-you' })
        r.stopping = false
        record({ role: r.name, kind: 'ended', how: e.how, ...(e.outcome ? { outcome: e.outcome } : {}), may_still_be_running: e.may_still_be_running })
        break
    }
    changed()
  }
  // The end of a turn in a conversation: what was cut short says so, a login that is missing is named
  // as what it is, the conversation is saved, and a message that waited goes next.
  function turned(r, outcome) {
    r.cutting = undefined
    const cut = r.thread.find(i => i.writing)
    if (cut) delete cut.writing
    const at = r.thread.findLastIndex(i => i.kind === 'you' && !i.queued)
    const last = r.thread.findLast(i => !i.queued)
    if (outcome === 'failed') {
      if (last?.kind === 'role' && r.thread.indexOf(last) > at && /\/login\b/.test(last.text)) {
        r.thread.splice(r.thread.indexOf(last), 1)
        push(r, { kind: 'event', event: 'signed-out' })
      } else push(r, { kind: 'event', event: 'failed' })
    } else if (outcome === 'interrupted' && !r.stopping) push(r, { kind: 'event', event: 'cut' })
    // The session is over, so nothing that waited for it goes by itself.
    const over = outcome === 'ended' || r.stopping
    if (over) for (const i of r.thread) if (i.queued) { delete i.queued; i.unsent = true }
    save(r)
    if (!over) setImmediate(() => void next(r))
  }
  const lasting = i => ['you', 'role', 'event'].includes(i.kind) && !i.writing && !i.live
  // An earlier file that couldn't be read or moved is never written over.
  const sealed = new Set()
  function shelve(r) {
    const sizes = r.thread.map(i => Buffer.byteLength(JSON.stringify(i)))
    let items = sizes.length, bytes = sizes.reduce((a, b) => a + b, 0), n = 0
    if (items <= KEPT_TALK.items && bytes <= KEPT_TALK.bytes) return
    while (n < sizes.length - 1 && !r.thread[n].queued && !r.thread[n].writing && (items > KEPT_TALK.items / 2 || bytes > KEPT_TALK.bytes / 2)) { bytes -= sizes[n++]; items-- }
    const old = r.thread.slice(0, n).filter(i => lasting(i) && i.event !== 'shelved')
    for (const i of old) records.append(file(r.name, 'conversation-earlier.jsonl'), i)
    r.thread = [{ at: iso(), kind: 'event', event: 'shelved' }, ...r.thread.slice(n)]
  }
  function save(r) {
    try { if (!sealed.has(r.name)) shelve(r) } catch { /* all of it stays here */ }
    try {
      need(!sealed.has(r.name))
      storage?.()
      writeJson(file(r.name, 'conversation.json'), { version: 1, at: o.now().getTime(), 
      // One still waiting when the app closes was never sent, and says so next time.
      thread: r.thread.filter(lasting).map(({ queued, ...i }) => queued ? { ...i, unsent: true } : i) })
      r.unsaved = false
    } catch {
      if (!r.unsaved) push(r, { kind: 'event', event: 'unsaved' })
      r.unsaved = true
    }
  }
  function restored(name) {
    if (!talk) return []
    const path = file(name, 'conversation.json')
    let saved
    try { saved = records.readJson(path) } catch (error) { if (error.code === 'ENOENT') return [] }
    if (saved?.version !== 1 || !Array.isArray(saved.thread)) {
      // Set aside and never written over: it may be all that is left of what was said.
      try { fs.renameSync(path, file(name, `conversation-unread-${o.now().getTime()}.json`)) } catch { sealed.add(name) }
      return [{ at: iso(), kind: 'event', event: 'unread' }]
    }
    return saved.thread.filter(i => i && lasting(i) &&
      (i.kind === 'event' ? typeof i.event === 'string' : typeof i.text === 'string') && typeof i.at === 'string')
  }
  // The oldest message still waiting, once the role can take it.
  function next(r) {
    const waits = r.thread.find(i => i.queued)
    if (!waits || closed || r.sup?.state !== 'idle') return
    const sent = (r.queue ?? Promise.resolve()).then(async () => {
      if (!r.thread.includes(waits) || r.sup?.state !== 'idle') return
      const out = await perform(r, { action: 'send', role: r.name, text: waits.text, waited: waits })
      if (out.ok) return
      // It never went, so it doesn't stay as if it might.
      delete waits.queued
      waits.unsent = true
    }).catch(() => { delete waits.queued; waits.unsent = true }).then(changed)
    r.queue = sent
  }
  const live = s => !!s && ['starting', 'idle', 'working', 'waiting-on-owner', 'stopping'].includes(s.state)
  const unsettled = r => r.sup?.state === 'failed' && r.sup.reason === 'may_still_be_running' && !r.settled

  // One start at a time per role, tracked until it settles so close waits for it.
  function start(r, resume, move = false, fresh = false, explicitResume = false) {
    const p = begin(r, resume, move, fresh, explicitResume)
    starts.add(p)
    const done = () => starts.delete(p)
    p.then(done, done)
    return p
  }
  async function begin(r, ...rest) {
    try { return await launch(r, ...rest) } finally {
      if (r.preparing) { r.preparing = undefined; changed() }
    }
  }
  async function launch(r, resume, move, fresh, explicitResume) {
    if (closed) return { refused: 'closed' }
    if (live(r.sup)) return { refused: 'busy' }
    if (hosted && r.resumeBlocked && !explicitResume) return { refused: 'may-still-run' }
    if (hosted && r.cancelStart) return { refused: 'stopped' }
    if (hosted && (r.unavailable || r.hosted || unsettled(r))) return { refused: 'hosting-unavailable' }
    // Recovery under a hold must never enter workspace setup or claim preparation.
    if (providerBlocked) {
      if (!hosted || !explicitResume || !resume || move || fresh) return { refused:'hosting-unavailable' }
      r.recoveryChecked = false
      try {
        const saved = savedSession(r.name)
        need(saved && saved.session === resume && isDeepStrictEqual(r.saved,saved))
        const outcome = await o.hosting.checkPrevious(saved)
        if (closed || r.cancelStart) return { refused:closed ? 'closed' : 'stopped' }
        need(isDeepStrictEqual(savedSession(r.name),r.saved))
        need(outcome === 'may-still-run' || outcome === 'checked-only')
        r.resumeBlocked = outcome === 'may-still-run'
        r.recoveryChecked = !r.resumeBlocked
        changed()
        return { refused:r.resumeBlocked ? 'may-still-run' : 'hosting-unavailable' }
      } catch { return unavailable(r) }
    }
    let dir
    try {
      storage?.()
      dir = worktree(r.name)
    } catch (error) {
      if (storage) return unavailable(r)
      throw error
    }
    if (hosted) {
      r.sup = r.usage = undefined
      r.preparing = iso()
      changed()
      try {
        if (resume && move) {
          // A new claim cannot authenticate the previous appointment.
          // Confirm the same registered role before even requesting a move.
          const prior = reading
          await refresh()
          if (closed || r.cancelStart || read <= prior || read !== reading || roster.state !== 'ready' || !r.saved?.holder.roleId ||
              r.saved.session !== resume || listed(r.name)?.id !== r.saved.holder.roleId)
            return { refused: 'identity' }
        }
        const saved = resume && !move ? r.saved : undefined
        if (resume && !move) need(saved && saved.session === resume)
        const handle = await o.hosting.prepare({ ship: cfg.ship, role: r.name, ...origin, move, resume: !!resume,
          ...(saved ? { explicitResume, saved: checkpoint(r.name, saved) } : {}) })
        if (saved && handle?.refused === 'may-still-run') {
          r.resumeBlocked = true
          changed()
          return { refused: 'may-still-run' }
        }
        r.resumeBlocked = false
        const { claim, request } = handle
        need(handle.ship === cfg.ship && handle.role === r.name &&
          typeof claim === 'string' && /^cl_[A-Za-z0-9_-]{1,64}$/.test(claim) &&
          typeof request === 'string' && /^rq_[A-Za-z0-9_-]{1,64}$/.test(request) &&
          ['recordProcess', 'activate', 'invalidate', 'finish'].every(k => typeof handle[k] === 'function'))
        // A resumed conversation may not silently switch to an unbound
        // briefing if the role moves after main checked the saved holder.
        const expected = handle.expectedBinding
        if (expected !== undefined || (resume && !move)) {
          need(expected && typeof expected.binding === 'string' && /^bd_[A-Za-z0-9_-]{1,64}$/.test(expected.binding) &&
            Number.isSafeInteger(expected.epoch) && expected.epoch >= 0)
        }
        if (saved) need(claim === saved.claim && request === saved.request &&
          expected.binding === saved.holder.binding && expected.epoch === saved.holder.epoch)
        r.hosted = { handle, claim, request, fresh, roleId: resume ? r.saved?.holder.roleId : undefined,
          expected: expected && { binding: expected.binding, epoch: expected.epoch } }
        r.claim = claim
        if (resume) {
          const stamp = () => require('./crew-supervisor.cjs').bindingStamp({
            fleetHome: cfg.home, hostedClaim: claim, bindingFile: join(cfg.home, 'bindings', claim + '.token'),
          })
          try { r.hosted.preparedStamp = stamp() }
          catch { await unused(r); return { refused: 'identity' } }
          // A registration can be replaced while the native claim is being
          // prepared. A stale or superseded read cannot release the session.
          await claimed(r)
          let sameFile = false
          try { sameFile = r.hosted.preparedStamp === stamp() } catch { /* no longer verifiable */ }
          if (!sameFile || read <= r.needs || read !== reading || roster.state !== 'ready' ||
              (move && listed(r.name)?.id !== r.hosted.roleId)) {
            await unused(r)
            return { refused: 'identity' }
          }
        } else claimed(r)
      } catch { return unavailable(r) }
      if (closed || r.cancelStart) {
        await unused(r)
        return { refused: closed ? 'closed' : 'stopped' }
      }
    }
    // The host claims by itself when it starts or resumes unbound, unless the
    // role moved away from this session (then only Move here claims again).
    if (!hosted && (!r.claim || !fs.existsSync(join(cfg.home, 'bindings', `${r.claim}.token`)))) await claim(r)
    if (closed) return { refused: 'closed' }
    // A supervisor whose child may still run stays until that is settled.
    if (r.rebind && r.sup) {
      if (unsettled(r)) return { refused: 'may-still-run' }
      r.sup = r.usage = undefined
    }
    r.rebind = false
    let s
    try { s = r.sup ?? supervise(r, dir) } catch (error) {
      if (!hosted) throw error
      await unused(r)
      return { refused: 'spawn' }
    }
    // A start the supervisor refuses before any process exists leaves the
    // role's run as it was, so the cards and results of that run still match.
    const was = { run: r.run, uses: r.uses, ended: r.ended, settled: r.settled, resume: r.resume, group: r.group, usage: r.usage, generation: r.generation }
    r.run = (r.run ?? 0) + 1
    // Which conversation this is, for words addressed to it alone. A resume
    // carries on the same one; anything else replaces it.
    r.generation = (r.generation ?? 0) + (resume ? 0 : 1)
    r.uses = new Map()
    r.ended = undefined
    r.settled = undefined
    r.resume = resume
    r.group = undefined
    r.usage = undefined
    let out
    try {
      out = s.start(resume ? { resume } : {})
      if (hosted) out = await out
    } catch (error) {
      if (!hosted) throw error
      // A throw after spawning is not proof of exit.
      return abortStart(r, s)
    }
    if (hosted && ['hosting-unavailable', 'stopped'].includes(out.refused)) return out
    if (!out.ok && hosted) {
      if (r.hosted?.recorded && r.hosted.pid !== null) return abortStart(r, s)
      await unused(r)
    }
    if (!out.ok && out.refused !== 'spawn') Object.assign(r, was)
    if (out.ok) {
      // The group this start made, and when its leader began, so a later
      // stop can tell it from another process given the same id.
      if (s.pid && !r.group) r.group = { pgid: s.pid, born: o.leader(s.pid) }
      if (!hosted || (r.hosted?.active && !r.hosted.invalid && !closed)) {
        fs.rmSync(file(r.name, 'interrupted.json'), { force: true })
        r.interrupted = undefined
        // A new session knows nothing said above, so its first message carries it.
        if (talk) r.recall = !resume
        if (!hosted && !resume) r.earlier = false
      }
    }
    return out
  }

  async function stop(r) {
    // In a conversation the first press ends the reply and keeps the session. A second ends that too.
    if (talk && !r.cutting && r.sup?.state === 'working' && r.sup.interrupt().ok) {
      const run = r.cutting = {}
      setTimeout(() => { if (r.cutting === run) r.cutting = undefined }, 5000).unref?.()
      return { ok: true }
    }
    if (hosted) {
      r.epoch = (r.epoch ?? 0) + 1
      invalidate(r)
      if (!live(r.sup)) {
        r.cancelStart = true
        await r.opening
        r.cancelStart = false
        return { refused: 'state' }
      }
    } else await r.opening
    if (!live(r.sup)) return { refused: 'state' }
    r.stopping = true
    push(r, { kind: 'event', event: 'stopping', live: true })
    const p = r.sup.stop()
    changed()
    await p
    await r.hosted?.ending
    r.thread = r.thread.filter(i => !(i.kind === 'event' && i.event === 'stopping'))
    changed()
    return { ok: true }
  }

  const alive = pgid => { try { o.kill(-pgid, 0); return true } catch (error) { return error.code !== 'ESRCH' } }
  // Try stopping again: the group whose end was never confirmed. It is
  // signalled only when it is the one this host started: its leader is the
  // process that began then. A group whose leader is gone can't be told from
  // another given the same id, so it is never signalled: it is confirmed only
  // once it has gone. Otherwise the role stays as it was, its supervisor kept.
  // Once confirmed, the supervisor drops its own locks and its tracking of the
  // group before anything else may replace it, and the role reads stopped.
  function stopAgain(r) {
    if (!unsettled(r)) return { refused: 'state' }
    const g = r.group
    let confirmed = false, how, leaderless = false
    if (g && g.born && !alive(g.pgid)) { confirmed = true; how = 'gone' }
    else if (g && g.born) {
      const now = o.leader(g.pgid)
      if (now && now !== g.born) { confirmed = true; how = 'gone' }
      else if (now === g.born) {
        try { o.kill(-g.pgid, 'SIGKILL') } catch { /* gone */ }
        if (!alive(g.pgid)) { confirmed = true; how = 'sigkill' }
      } else leaderless = true
    }
    if (confirmed) {
      if (!r.sup.retire().ok) return { refused: 'unverified' }
      void finish(r)
      r.settled = true
    }
    const unverified = !(g && g.born) || leaderless
    record({ role: r.name, kind: 'stop-again', confirmed, ...(how ? { how } : {}), ...(unverified ? { unverified: true } : {}) })
    return confirmed ? { ok: true } : { refused: unverified ? 'unverified' : 'still-running' }
  }

  // Each role's actions run one after another, but Stop: it waits only for an
  // action that may start a child, never for a send or an answer verifying.
  const OPENS = new Set(['start', 'resume', 'new', 'retry', 'claim'])
  async function act(request, sender) {
    need(request && typeof request === 'object' && typeof request.role === 'string' && NAME.test(request.role))
    need(roster.list.some(x => x.name === request.role) || roles.has(request.role))
    const r = role(request.role)
    if (request.action === 'stop') return stop(r)
    // Reads only, so it neither waits for a turn nor holds one up.
    if (request.action === 'check-review') return checkReply(r, request.id, sender)
    if (request.action === 'show-reviews' || request.action === 'hide-reviews') return reviews(r, request)
    if (hosted && ['send', 'answer'].includes(request.action) && !r.hosted?.active) return { refused: 'state' }
    const epoch = r.epoch
    const p = (r.queue ?? Promise.resolve()).then(() =>
      hosted && r.epoch !== epoch ? { refused: 'stopped' } : perform(r, request))
    r.queue = p.catch(() => {})
    if (OPENS.has(request.action)) r.opening = r.queue
    return p
  }

  // Crew messages the Engine holds, on First mate's page. The saved pointers
  // say that some exist; their text is read only when the owner asks, as the
  // exact holder that sent them, and lives no longer than that holder's hold
  // or its own pointer.
  const history = hosted ? o.hosting?.history : undefined
  let kept = { rows: [], unreadable: 0 }, showings = 0, checkSequence = 0
  const saved = row => kept.rows.some(x => isDeepStrictEqual(x, row))
  function pointers() {
    if (!history) return
    try { kept = history.saved() } catch { kept = { rows: [], unreadable: 1 } }
    // A pointer cleared, archived or replaced takes its messages with it for good.
    const h = roles.get('first-mate')?.hosted, open = h?.reviews
    if (!open?.items.length) return
    open.items = open.items.filter(i => saved(i.row))
    if (open.pending && !open.items.includes(open.checking)) open.pending.abort()
    if (!open.items.length && open.state === 'shown') h.reviews = undefined
  }
  const bound = r => r.hosted?.active && !r.hosted.invalid && !r.unavailable && r.sup?.identity === 'bound' ? r.hosted.holder : undefined
  const sentBy = (row, holder) => !!holder && row.sender.binding === holder.binding && row.sender.epoch === holder.epoch
  // One showing, from the offer until it is hidden or its session ends. A press
  // names the showing it was drawn for, so a late one does nothing.
  const showing = h => h.reviews ??= { id: `review-${++showings}`, state: 'ready', items: [] }
  function cancelCheck(id, sender) {
    const mine = roles.get('first-mate')?.hosted?.reviews
    if (mine?.checking && mine.checking.checkId === id && mine.window === sender) mine.pending?.abort()
  }
  async function checkReply(r, id, sender) {
    const h = r.hosted, mine = h?.reviews
    if (!history || r.name !== 'first-mate' || !mine || mine.state !== 'shown' || mine.pending)
      return { refused:'state' }
    pointers()
    const matches = mine.items.filter(x => x.checkId === id)
    if (matches.length !== 1 || !sender || sender.isDestroyed()) return { refused:'state' }
    const item = matches[0]
    if (!id || !item || item.failed || !item.request || item.reply) return { refused:'state' }
    const control = new AbortController()
    const valid = () => !closed && !control.signal.aborted && !sender.isDestroyed() && r.hosted === h && h.reviews === mine &&
      mine.pending === control && mine.items.includes(item) && sentBy(item.row, bound(r))
    mine.pending = control
    mine.checking = item
    mine.window = sender
    const abort = () => control.abort()
    const events = ['destroyed','render-process-gone','did-start-navigation']
    const timer = setTimeout(() => control.abort(), 10000)
    try {
      for (const event of events) sender.once(event, abort)
      if (!valid()) return { refused:'state' }
      item.check = 'checking'
      changed()
      const read = await history.read(item.row,valid,control.signal)
      pointers()
      if (!valid() || !isDeepStrictEqual(read.request,item.request)) throw Error()
      if (read.reply) item.reply = read.reply
      item.check = read.reply ? 'answered' : 'waiting'
      return { ok:true }
    } catch {
      item.check = 'unavailable'
      return { refused:'state' }
    } finally {
      clearTimeout(timer)
      for (const event of events) sender.removeListener(event, abort)
      if (mine.pending === control) {
        delete mine.window
        delete mine.pending
        delete mine.checking
        if (item.reply) delete item.checkId
        else item.checkId = 'check-'+(++checkSequence)
      }
      if (!closed && h.reviews === mine) changed()
    }
  }
  async function reviews(r, { action, id }) {
    const h = r.hosted, mine = h?.reviews
    if (closed || !history || r.name !== 'first-mate' || !bound(r) || !mine || mine.id !== id) return { refused: 'state' }
    if (mine.state === 'reading') return { refused: 'busy' }
    if (action === 'hide-reviews') {
      if (mine.state !== 'shown') return { refused: 'state' }
      mine.pending?.abort()
      h.reviews = undefined
      h.hidden = +o.now()
      changed()
      return { ok: true }
    }
    if (mine.state !== 'ready') return { refused: 'state' }
    // The second half of a double press on Hide lands on the Show drawn in its
    // place. It reads nothing; a held key is refused for as long as it repeats.
    if (Math.abs(+o.now() - h.hidden) < DOUBLE_PRESS) { h.hidden = +o.now(); return { refused: 'state' } }
    pointers()
    const rows = kept.rows.filter(row => sentBy(row, bound(r)))
    if (!rows.length) { changed(); return { refused: 'state' } }
    mine.state = 'reading'
    changed()
    const live = row => !closed && r.hosted === h && h.reviews === mine && sentBy(row, bound(r))
    for (const row of rows) {
      pointers()
      if (!live(row)) break
      if (!saved(row)) continue
      let read
      try { read = await history.read(row, () => live(row)) } catch { read = { failed: true } }
      mine.items.push({ row, ...read, ...(!read.failed && read.request && !read.reply ? {checkId:'check-'+(++checkSequence)} : {}) })
    }
    const ok = live(rows[0])
    if (ok) {
      mine.state = 'shown'
      pointers()
      if (!mine.items.length) h.reviews = undefined
    } else if (h.reviews === mine) h.reviews = undefined
    changed()
    return ok && h.reviews === mine ? { ok: true } : { refused: 'state' }
  }
  function reviewsShown(r) {
    if (r.name !== 'first-mate') return
    // What is on show is checked against its pointer at every display.
    if (r.hosted?.reviews?.items.length) pointers()
    if (!kept.rows.length && !kept.unreadable) return
    const holder = bound(r), own = holder ?? r.saved?.holder
    const rows = kept.rows.filter(row => sentBy(row, own))
    const open = holder && rows.length ? showing(r.hosted) : undefined
    return {
      state: !rows.length ? 'none' : open?.state ?? 'held', ...(open ? { id: open.id } : {}),
      ...(rows.length < kept.rows.length ? { elsewhere: true } : {}), ...(kept.unreadable ? { unreadable: true } : {}),
      items: open?.state === 'shown' ? open.items.map(({ row, ...i }) => ({ ...i, ...(i.reply ? reviewSource(row) : { voyage: row.voyage }) })) : [],
    }
  }

  async function perform(r, request) {
    // Queued before a close, run after it: refused, so nothing starts, sends
    // or answers once the crew is stopping.
    if (closed) return { refused: 'closed' }
    const s = r.sup
    if (hosted && request.action !== 'stop-again' && (r.unavailable || r.hosted?.invalid)) return { refused: 'hosting-unavailable' }
    if (hosted && ['send', 'answer'].includes(request.action) && !r.hosted?.active) return { refused: 'state' }
    switch (request.action) {
      case 'start': return start(r)
      case 'resume': need(r.session); return start(r, r.session, false, false, true)
      case 'new':
        if (live(s)) return { refused: 'busy' }
        if (hosted) return start(r, undefined, false, true)
        r.session = undefined; fs.rmSync(file(r.name, 'session.json'), { force: true }); return start(r)
      case 'retry':
        if (live(s)) {
          await s.recheck()
          if (roster.state !== 'ready') await refresh()
          changed()
          return { ok: true }
        }
        return start(r, r.session)
      case 'claim':
        if (hosted) return start(r, r.session, true)
        // Ask to hold, or Move here: a new claim for the owner to approve. A
        // child running now keeps its token; the next start uses the new one.
        await claim(r)
        await refresh()
        if (!live(s)) return start(r, r.session)
        return { ok: true }
      case 'stop-again': { const out = stopAgain(r); await r.hosted?.ending; changed(); return out }
      case 'send': {
        need(text(request.text, 32 * 1024) && request.text.trim() && request.text.isWellFormed() && !request.text.includes('\0'))
        // In a conversation, words written while the role is busy wait their turn, in plain sight.
        if (talk && s?.state === 'working' && !request.waited && !request.local && request.workKey === undefined) {
          push(r, { kind: 'you', text: request.text, queued: true })
          save(r)
          changed()
          return { ok: true }
        }
        if (!s) return { refused: 'state' }
        const addressed = request.conversation !== undefined
        const scoped = request.workKey !== undefined
        if (scoped && (!addressed || request.local || typeof request.workKey !== 'string')) return { refused:'work' }
        let work
        const verifyWork = async () => {
          work = await o.pinMessage?.(request.workKey)
          return !!work && work()
        }
        const seatCurrent = () => {
          const seat = listed(r.name)
          return !closed && (!addressed || request.conversation === r.conversation) && r.sup === s && roster.state === 'ready' &&
            s.matchesHolder?.(seat?.holder, seat?.id) === true && (!hosted || (r.hosted?.active && !r.hosted.invalid))
        }
        const current = () => seatCurrent() && (!scoped || work?.())
        if (addressed && !seatCurrent()) return { refused: 'identity' }
        if (hosted && s.identity === 'bound' && roster.state !== 'ready') return { refused: 'identity' }
        // The words go to whoever the page named, or nowhere: asked now, and
        // again once the supervisor's fresh check is in. What that check found
        // decides: the roster read it is compared with may be older.
        const now = () => present(r, listed(r.name), standing(r, listed(r.name)))
        const local = request.local === true
        const same = p => !p.composer && !!p.local === local && (!local || request.generation === r.generation)
        const before = now()
        if (before.composer) return { refused: 'state' }
        if (!same(before)) return { refused: 'recipient' }
        // The regular composer has no conversation handle. It still needs
        // a current seat both now and after the asynchronous binding probe.
        const pin = addressed || (hosted && !local)
        if (pin && !seatCurrent()) return { refused: 'identity' }
        const topic = scoped ? Object.freeze({workKey:request.workKey, conversation:request.conversation}) : undefined
        const earlier = talk && r.recall ? recall(r.thread, title(r.name)) : undefined
        const out = await s.send((earlier?.text ?? '') + request.text, pin ? current : undefined, undefined,
          identity => r.sup === s && (identity === 'bound') === !local && same(now()), scoped ? verifyWork : undefined, topic)
        if (out.ok) {
          r.recall = false
          if (earlier) push(r, { kind: 'event', event: earlier.whole ? 'recalled' : 'recalled-part' })
        }
        if (out.ok && request.waited) {
          const { queued, ...sent } = request.waited
          r.thread.splice(r.thread.indexOf(request.waited), 1)
          push(r, { ...sent, at: iso() })
        } else if (out.ok) push(r, { kind: 'you', text: request.text, ...(topic ? {topic} : {}) })
        if (out.ok && talk) save(r)
        changed()
        return out
      }
      case 'answer': {
        need(request.behavior === 'allow' || request.behavior === 'deny')
        const c = s && card(r, request.id)
        need(c && c.state === 'waiting' && c.run === r.run)
        // A request Marlotte can't show exactly can be denied, never allowed.
        if (request.behavior === 'allow' && c.unclear) return { refused: 'unclear' }
        c.state = request.behavior === 'allow' ? 'allowing' : 'denying'
        r.answering = true
        changed()
        let out
        try { out = await s.answer(c.request, request.behavior) } finally { r.answering = false }
        if (out.ok) {
          c.answeredAt = iso()
          c.state = request.behavior === 'allow' ? 'sent' : 'denied'
        } else if (c.state === 'allowing' || c.state === 'denying') {
          c.state = out.refused === 'stale' || out.refused === 'closed' ? 'withdrawn' : 'waiting'
        }
        record({ role: r.name, kind: 'answer', behavior: request.behavior, outcome: out.ok ? 'sent' : 'refused' })
        changed()
        return out
      }
    }
    throw Error('Unavailable')
  }

  // `reading` numbers each roster read and `read` is the last that succeeded.
  // What the roster says of a role counts only if read after `r.needs`.
  let reading = 0, read = 0
  function reread(r) {
    r.needs = reading
    if (!closed) return refresh()
  }
  // Our own new claim is in no roster read before it.
  function claimed(r) {
    r.awaiting = true
    return reread(r)
  }
  // Remembers the binding this session was verified with, to tell it later
  // from a replacement's.
  function holds(r, seat) {
    const holder = seat?.holder
    if (r.sup?.identity !== 'bound' || r.sup.matchesHolder?.(holder, seat?.id) !== true) return false
    r.tenure = { binding: holder.binding }
    return true
  }
  function recheck(r) {
    const s = r.sup, was = s.identity, mine = r.rechecking = { sup: s }
    // A check already running may have asked before the change: never its answer.
    void s.recheck().then(() => {
      if (r.rechecking === mine) r.rechecking = undefined
      if (r.sup === s && was === 'bound') r.disputed = true
      changed()
    })
  }
  // Where a running session stands, once the roster is taken into account.
  // undefined leaves the session's own check to speak for itself.
  function standing(r, l) {
    const identity = r.sup?.identity
    const fresh = read > (r.needs ?? 0), down = roster.state === 'unreachable' || roster.state === 'unavailable'
    // A failed observer read retains display labels only. Do not enable
    // the role composer on the strength of the previous roster.
    if (identity === null || (hosted && identity === 'bound' && down)) return 'checking'
    if (identity === 'not-bound') return down ? 'engine' : !fresh || r.rechecking?.sup === r.sup ? 'checking' : undefined
    if (identity === 'given-away') {
      // The binding is known to have ended; only a later read says what followed.
      if (roster.state !== 'ready' || !fresh || !l) return 'ended'
      if (!l.holder) return 'released'
      return r.lost && l.holder.binding !== r.lost.binding ? 'given' : 'ended'
    }
    if (identity === 'bound' && r.sup.matchesHolder?.(l?.holder, l?.id) === false) {
      if (roster.state === 'loading') return 'checking'
      if (roster.state !== 'ready') return 'engine'
      return fresh && r.disputed ? 'not-held' : 'checking'
    }
  }
  async function refresh() {
    const mine = ++reading
    clearTimeout(timer)
    try {
      const reply = await o.exec(['--caller', 'app:observer', 'call', 'crew.roles', '--op-version', String(VERSION), '--input', JSON.stringify({ scope: { ship: cfg.ship } })])
      need(reply && reply.ok === true && Array.isArray(reply.result?.roles))
      if (mine !== reading) return
      // Reject an ambiguous observer snapshot before any review or
      // message can select a seat by name. No first-match fallback.
      if (hosted) {
        const names = new Set(), ids = new Set(), bindings = new Set()
        for (const row of reply.result.roles) {
          need(row && row.ship === cfg.ship && typeof row.name === 'string' && NAME.test(row.name))
          for (const [set, key] of [[names,row.name], [ids,row.role?.id], [bindings,row.holder?.binding]]) {
            if (key === undefined) continue
            need(!set.has(key))
            set.add(key)
          }
        }
      }
      const list = reply.result.roles.filter(x => x && x.ship === cfg.ship && typeof x.name === 'string' && NAME.test(x.name)).map(x => ({
        id: x.role?.id, name: x.name, title: typeof x.role?.title === 'string' ? x.role.title : x.name,
        holder: x.holder ? {
          binding: x.holder.binding, epoch: x.holder.epoch,
          label: typeof x.holder.label === 'string' ? sup.redact(x.holder.label, process.env.HOME, [x.holder.binding, x.role?.id]) : '',
          harness: typeof x.holder.harness === 'string' ? sup.redact(x.holder.harness, process.env.HOME, [x.holder.binding, x.role?.id]) : '',
          since: String(x.holder.since ?? '') } : undefined,
        claims: (Array.isArray(x.claims) ? x.claims : []).map(c => ({ claim: c?.claim })),
      }))
      // A claim of ours that left the list was approved or declined: verify now.
      for (const [name, r] of roles) {
        const before = roster.list.find(x => x.name === name)?.claims.some(c => c.claim === r.claim)
        const after = list.find(x => x.name === name)?.claims.some(c => c.claim === r.claim)
        const seat = list.find(x => x.name === name)
        const moved = r.sup?.identity === 'bound' && r.sup.matchesHolder?.(seat?.holder, seat?.id) === false
        if (holds(r, seat)) r.disputed = false
        // Approved before any read listed it: it never left a list, so check once.
        const missed = r.awaiting && !after && mine > r.needs && r.sup?.identity === 'not-bound'
        if (after || missed) r.awaiting = false
        if (moved || missed || (before && !after)) {
          if (r.sup?.pid && (!hosted || r.hosted?.active)) recheck(r)
          else r.disputed = true
        }
      }
      read = mine
      roster = { state: list.length ? 'ready' : 'none', list }
    } catch (error) {
      if (mine !== reading) return
      roster = { ...roster, state: error instanceof Unreachable ? 'unreachable' : 'unavailable' }
    }
    pointers()
    changed()
    if (!closed) { timer = setTimeout(refresh, o.poll); timer.unref?.() }
  }

  function view() {
    const known = ['ready', 'none'].includes(roster.state)
    const names = [...new Set([...(talk && known ? Object.keys(TALKERS) : []), ...roster.list.map(x => x.name), ...roles.keys()])]
    return {
      state: talk && known ? 'ready' : roster.state, login: simulated ? 'offline' : 'shared',
      roles: names.map(name => {
        const r = role(name), l = listed(name), p = present(r, l, standing(r, l))
        const crew = reviewsShown(r)
        // The roster identifies the role holder, independently of this process.
        // Never pass binding IDs, pending claims or stale labels to the page.
        // A holder known to have ended, or read before ours was verified, is unknown.
        const outdated = p.running && (p.notice === 'ended' || (r.sup?.identity === 'bound' && !(read > (r.needs ?? 0))))
        const assignment = talk && known && !l && !p.running ? 'vacant' : roster.state !== 'ready' || !l || outdated ? 'unknown'
          : l.holder ? { harness: l.holder.harness, label: l.holder.label } : 'vacant'
        const matches = roster.state === 'ready' && r.sup?.matchesHolder?.(l?.holder, l?.id)
        const holding = matches ? l.holder.since : undefined
        return { name, title: title(name), ...(simulated ? { offline: true } : {}), ...(talk ? { talk: true } : {}), assignment, since: p.status === 'starting' && r.preparing ? r.preparing : r.since, ...p, ...(hosted ? { hosted: true, unavailable: !!r.unavailable } : {}), ...(holding ? { holding, conversation: r.conversation } : {}),
          ...(r.recoveryChecked ? { recoveryChecked: true } : {}),
          ...(providerBlocked ? { providerBlocked: true } : {}),
          ...(r.resumeBlocked ? { resumeBlocked: true } : {}), ...(r.interrupted ? { interruptedAt: r.interrupted.at } : {}), resumable: !!r.session,
          ...(p.running ? { generation: r.generation } : {}),
          ...(r.earlier ? { earlier: true } : {}), ...(crew ? { reviews: crew } : {}),
          ...(r.usage ? { usage: { ...r.usage } } : {}),
          ...(r.measures ? { measures: { ...r.measures } } : {}),
          thread: r.thread.map(shown) }
      }),
    }
  }

  // What the window sees of an item: the host's own bookkeeping stays here.
  // Keep the original appointment private. A title or a quoted message
  // never determines a destination. A replacement gets no shortcut.
  const reviewSources = new WeakMap()
  function reviewSource(row) {
    const pin = row.recipient, engineer = roles.get('engineer')
    const seat = listed('engineer')
    const holder = engineer && bound(engineer)
    const current = pin && holder && !engineer.stopping && Number.isSafeInteger(engineer.conversation) &&
      listedHolder('engineer', pin.id, pin.binding, pin.epoch) &&
      pin.binding === holder.binding && pin.epoch === holder.epoch && engineer.sup.matchesHolder?.(seat.holder, seat.id)
    const source = { voyage: row.voyage }
    if (current) return { ...source, author: { conversation: engineer.conversation, label: seat.holder.label } }
    // A stopped session is not evidence of a changed appointment.
    if (!pin?.id || roster.state !== 'ready' || seat?.id !== pin.id ||
        roster.list.filter(x => x.name === 'engineer').length !== 1) return source
    if (!seat.holder) return { ...source, reviewerState: 'vacant' }
    if (seat.holder.binding && Number.isSafeInteger(seat.holder.epoch) &&
        (seat.holder.binding !== pin.binding || seat.holder.epoch !== pin.epoch))
      return { ...source, reviewerState: 'changed' }
    return source
  }
  function shown(i) {
    const row = reviewSources.get(i)
    if (row) return { ...i, ...reviewSource(row) }
    const { request, run, use, ...rest } = i
    return i.kind === 'card' ? { ...rest, fields: i.fields.map(f => ({ ...f })) } : rest
  }

  // Roles a quit would stop mid-work, for the quit sheet: an Allow once still
  // being sent is not one the role was given.
  function busy() {
    return view().roles.filter(x => x.busy).map(x => ({
      name: x.name, title: x.title, since: x.since, status: x.status,
      sending: x.thread.some(i => i.kind === 'card' && i.state === 'allowing'),
      granted: x.thread.some(i => i.kind === 'card' && i.state === 'sent') }))
  }

  // Stop crew and quit: each busy role is marked Interrupted for the next
  // open, then every session stops.
  async function quit() {
    try {
      for (const x of busy()) writeJson(file(x.name, 'interrupted.json'), { at: iso() })
    } finally {
      // Losing storage cannot leave any role running or able to approve.
      await close()
    }
  }

  // Every running session starts to stop in this same turn, before close
  // waits on anything: a start held on its claim must not leave another role
  // free to send an allow. A stop expires its pending requests, so an answer
  // still verifying is refused. Starts in flight then finish (each refuses
  // once it sees the close, so no child begins after the stop), and close
  // resolves when both the starts and the stops have.
  async function close() {
    closed = true
    for (const check of [...waiting]) check()
    clearTimeout(timer)
    for (const r of roles.values()) invalidate(r)
    const stops = [...roles.values()].filter(r => live(r.sup) || (r.hosted && r.sup?.pid)).map(r => r.sup.stop())
    await Promise.all([Promise.allSettled([...starts]), ...stops])
    await Promise.all([...endings])
  }

  void refresh()
  return { view, act, busy, quit, close, refresh, signalInbox, reviewRole, cancelCheck }
}

// The window's side: the renderer reads the view and names a role, an action
// and the owner's words or answer. The preload lets an action through only
// from a trusted press of its own control. Stop crew and quit asks the app to
// quit, which readies every window before host.quit marks the busy roles
// Interrupted and stops every role.
function serve(journal, handle, broadcast, quit, hosting, pinMessage) {
  // Missing main-process wiring must never select the standalone CLI path.
  // Neither the stage configuration nor an IPC request can opt out.
  // Never let an unpinned package start a native session.
  if (journal.state !== undefined || hosting !== undefined) need(typeof journal.crew.crewStorageId === 'string')
  const host = open({ ...journal.crew, state: journal.state, cli: journal.cli, cliHash: journal.cliHash,
    home: journal.home, repo: journal.repo, requiresHosted: true },
    { hosting, pinMessage, changed: () => broadcast('crew-changed') })
  handle('crew-read', () => host.view())
  handle('crew-cancel-check', (sender, id) => host.cancelCheck(id, sender))
  handle('crew-act', async (sender, { waited, ...request } = {}) => {
    // Writing to a role that isn't running is what starts it. Every other press is the host's alone.
    if (hosting?.open && ['send', 'start', 'resume', 'new', 'retry'].includes(request?.action)) {
      const seat = host.view().roles.find(r => r.name === request.role)
      if (!seat?.running || (seat.notice === 'claim' && request.action !== 'send')) {
        if (seat && !(await hosting.open(sender, request.role, request.action === 'new'))) return { refused: 'state' }
        if (request.action !== 'send') return { ok: true }
      }
    }
    return host.act(request, sender)
  })
  // The app quits only once every window is ready; it then calls host.quit.
  handle('crew-quit', () => quit())
  return host
}

module.exports = { open, serve, present, validate, cli, Unreachable, PROVIDER, HARNESS, LABEL }
