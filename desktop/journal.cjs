'use strict'
// View of a Voyage's journal, through the Engine's CLI alone.
// The packager pins the CLI and the Engine home. The renderer supplies nothing
// but which listed Voyage to show: no path, op, caller or input. Only the three
// read operations are sent from here, as an observer. The Engine grants every
// socket caller all permissions, so this allowlist, not the Engine, is what
// keeps these reads read only. The Sitting's three kinds of record are written by
// sitting.cjs alone, and only when the packager enrolled a place for its pending
// actions.
const fs = require('node:fs')
const os = require('node:os')
const { join, isAbsolute, sep } = require('node:path')
const { createHash } = require('node:crypto')
const { execFile } = require('node:child_process')

const READS = new Set(['voyage.list', 'voyage.brief', 'voyage.entries'])
const CALLER = 'app:observer'
// Each read at the one version this host was built for. voyage.entries is at 2,
// which includes `return` entries; version 1 leaves them out.
const VERSION = { 'voyage.list': 1, 'voyage.brief': 1, 'voyage.entries': 2 }
const PAGE = 500, MAX_ENTRIES = 5000, HASH_LIMIT = 16 * 1024 * 1024
const POLL = 2500
// Every read leaves a receipt. While the Voyage's last entry is unchanged a poll
// is one voyage.list; the whole record, and its file evidence, is read again at
// least this often.
const RECHECK = 60_000
const digest = data => createHash('sha256').update(data).digest('hex')
const need = condition => { if (!condition) throw Error('Unavailable') }
const text = (s, max = 8192) => typeof s === 'string' && Buffer.byteLength(s) <= max
const maybe = (s, max) => s === undefined || text(s, max)
const list = (a, max = 256) => a === undefined || (Array.isArray(a) && a.length <= max)
const LEVELS = ['external', 'recorded', 'supervised']
const user = os.userInfo().homedir

// This Mac's own Engine home is never read by a development build.
function daily(home, mac = user) {
  const own = join(mac, 'Library', 'Application Support', 'Marlotte')
  const real = fs.realpathSync(home)
  const roots = [own, fs.existsSync(own) ? fs.realpathSync(own) : own]
  return roots.some(root => real === root || real.startsWith(root + sep))
}

class Unreachable extends Error {}
// The Engine answered that it has no such operation at the pinned version: it is
// older than this desktop, which needs voyage.entries version 2.
class Outdated extends Error {}

function send(binding, op, input) {
  need(READS.has(op))
  need(digest(fs.readFileSync(binding.cli)) === binding.cliHash)
  return new Promise((resolve, reject) => {
    // Pinned, so a newer brief, list or entry page never arrives unannounced.
    execFile(binding.cli, ['--json', '--caller', CALLER, 'call', op, '--op-version', String(VERSION[op]), '--input', JSON.stringify(input)], {
      env: { MARLOTTE_FLEET_HOME: binding.home, PATH: '/usr/bin:/bin' },
      timeout: 5000, maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout) => {
      // 2 is the CLI's "no Engine answered". The CLI copy has no Engine beside
      // it and PATH has none, so it can never start one.
      if (error && error.code === 2) return reject(new Unreachable())
      if (error) {
        let refused
        try { refused = JSON.parse(stdout) } catch {}
        return reject(refused?.ok === false && refused.error?.code === 'unknown_op' ? new Outdated() : Error('Unavailable'))
      }
      try {
        const reply = JSON.parse(stdout)
        need(reply.ok === true && reply.receipt?.op === op && reply.receipt.v === VERSION[op] &&
          reply.receipt.caller?.kind === 'app' && reply.receipt.caller.id === 'observer' &&
          reply.result && typeof reply.result === 'object')
        resolve(reply.result)
      } catch (e) { reject(e) }
    })
  })
}

function summary(v) {
  need(text(v.voyage, 64) && text(v.title, 1024) && maybe(v.goal, 4096) && text(v.scope, 128) &&
    ['open', 'held', 'done', 'archived'].includes(v.status) && LEVELS.includes(v.level) &&
    Number.isSafeInteger(v.through) && text(v.last_recorded_at, 64))
  return { slug: v.voyage, title: v.title, goal: v.goal, scope: v.scope, status: v.status,
    level: v.level, through: v.through, recorded: v.last_recorded_at }
}

function entry(x) {
  need(x && text(x.id, 128) && Number.isSafeInteger(x.seq) && text(x.kind, 32) && x.body &&
    typeof x.body === 'object' && LEVELS.includes(x.level) && ['asserted', 'authenticated'].includes(x.trust) &&
    text(x.caller, 200) && text(x.occurred_at, 64) && text(x.recorded_at, 64) &&
    maybe(x.supersedes, 128) && list(x.refs, 64))
  for (const r of x.refs ?? [])
    need(['commit', 'branch', 'file', 'pr', 'url'].includes(r.kind) && text(r.id, 2048) &&
      (r.sha256 === undefined || /^[0-9a-f]{64}$/.test(r.sha256)))
  return x
}

async function entries(binding, voyage) {
  const all = []
  let after
  do {
    const page = await send(binding, 'voyage.entries', { voyage, limit: PAGE, ...(after === undefined ? {} : { after }) })
    need(Array.isArray(page.entries) && page.entries.length <= PAGE)
    all.push(...page.entries.map(entry))
    need(page.next_after === undefined || (Number.isSafeInteger(page.next_after) && page.next_after > (after ?? -1)))
    after = page.next_after
  } while (after !== undefined && all.length < MAX_ENTRIES)
  return { all, partial: after !== undefined }
}

// Whether a recorded file still has the bytes it was recorded with. Only files
// inside the bound repository are read, and only to hash them.
function checker(repo) {
  const root = repo && fs.realpathSync(repo)
  const cache = new Map()
  const check = ref => {
    if (ref.kind !== 'file' || !ref.sha256) return undefined
    if (!root) return 'unchecked'
    const raw = ref.id.startsWith('~/') ? join(user, ref.id.slice(2)) : ref.id
    if (!isAbsolute(raw)) return 'unchecked'
    let real
    try { real = fs.realpathSync(raw) } catch { return raw.startsWith(root + sep) ? 'missing' : 'unchecked' }
    if (!real.startsWith(root + sep)) return 'unchecked'
    try {
      const meta = fs.statSync(real, { bigint: true })
      if (!meta.isFile() || meta.size > HASH_LIMIT) return 'unchecked'
      const key = [real, meta.dev, meta.ino, meta.size, meta.mtimeNs, meta.ctimeNs].join(':')
      if (!cache.has(key)) cache.set(key, digest(fs.readFileSync(real)))
      return cache.get(key) === ref.sha256 ? 'matches' : 'changed'
    } catch { return 'missing' }
  }
  // A file in the bound repository is shown by its path inside it.
  check.label = ref => ref.kind === 'file' && root && ref.id.startsWith(root + sep) ? ref.id.slice(root.length + 1) : undefined
  return check
}

const who = caller => caller.slice(caller.indexOf(':') + 1)
const refs = (rs, check) => (rs ?? []).map(r => ({ kind: r.kind, id: r.id, label: check.label?.(r),
  ...(r.sha256 ? { sha256: r.sha256, hash: check(r) } : {}) }))

// The Engine's brief says what is current. Entries add who recorded each part
// and the evidence behind it, looked up by the ids the brief names. The brief
// shortens text to fit 8 KB; the entry it names has it whole.
function fold(voyage, brief, journal, check) {
  const byId = new Map(journal.all.map(x => [x.id, x]))
  const superseded = new Set(journal.all.map(x => x.supersedes).filter(Boolean))
  // `by` is always who recorded the entry. What an entry's body says about who did
  // the work (run_by, accepted_by) is a claim and keeps its own field.
  const source = x => x ? { level: x.level, by: who(x.caller), agent: x.caller.startsWith('agent:'), at: x.recorded_at } : { level: null }
  const latest = (kind, test) => journal.all.filter(x => x.kind === kind && !superseded.has(x.id) && test(x.body)).at(-1)

  function assignment(id) {
    const x = byId.get(id)
    if (!x) return undefined
    const b = x.body
    need(text(b.step, 128) && b.holder && text(b.holder.role, 128) && maybe(b.holder.alias, 128) &&
      maybe(b.holder.provider, 128) && maybe(b.holder.harness, 128) && maybe(b.branch, 256))
    const back = latest('handback', h => h.assignment === id)
    if (back) need(text(back.body.outcome) && list(back.body.claims, 64) && list(back.body.commits, 64))
    // The newest handback, sent back without acceptance.
    const returned = back && latest('return', r => r.handback === back.id)
    if (returned) need(text(returned.body.reason))
    const checks = journal.all.filter(v => v.kind === 'verification' && v.body.assignment === id && !superseded.has(v.id))
      .map(v => {
        const c = v.body
        need(text(c.run_by, 128) && text(c.candidate, 128) && text(c.command, 2048) &&
          Number.isSafeInteger(c.exit_code) && typeof c.independent === 'boolean')
        return { ranBy: c.run_by, candidate: c.candidate, command: c.command, exit: c.exit_code,
          independent: c.independent, refs: refs(v.refs, check), ...source(v) }
      }).reverse()
    const accepted = latest('acceptance', a => a.assignment === id)
    if (accepted) need(text(accepted.body.accepted_by, 128) && text(accepted.body.judgment))
    return {
      entry: id, step: b.step, holder: b.holder, branch: b.branch, ...source(x),
      handback: back && { entry: back.id, seq: back.seq, outcome: back.body.outcome, claims: back.body.claims ?? [], commits: back.body.commits ?? [],
        refs: refs(back.refs, check), ...source(back),
        ...(returned ? { returned: { reason: returned.body.reason, ...source(returned) } } : {}) },
      checks,
      accepted: accepted && { acceptedBy: accepted.body.accepted_by, judgment: accepted.body.judgment, ...source(accepted) },
    }
  }

  need(Array.isArray(brief.assignments) && Array.isArray(brief.decisions) && Array.isArray(brief.handbacks))
  const plan = brief.plan
  if (plan) need(text(plan.entry, 128) && Number.isSafeInteger(plan.revision) && Array.isArray(plan.steps) && plan.steps.length <= 256)
  const open = new Map(brief.assignments.map(a => [a.step, a.entry]))
  // A step whose assignment was accepted leaves the brief; its record stays.
  const held = step => open.get(step) ?? latest('assignment', b => b.step === step)?.id
  const planEntry = plan && byId.get(plan.entry)
  const planned = planEntry?.body.steps ?? plan?.steps ?? []
  need(Array.isArray(planned) && planned.length <= 256)
  const steps = planned.map(s => {
    need(text(s.id, 128) && text(s.title, 1024) && maybe(s.outcome, 4096) && maybe(s.role, 128) && list(s.needs, 64) &&
      ['waiting', 'queued', 'running', 'done', 'failed', 'held'].includes(s.status))
    const id = held(s.id)
    return { id: s.id, title: s.title, outcome: s.outcome, role: s.role, status: s.status, ...source(planEntry),
      assignment: id && assignment(id) }
  })
  const decisions = brief.decisions.map(d => {
    need(text(d.entry, 128) && text(d.question, 4096) && maybe(d.recommendation, 4096) && maybe(d.waiting_on, 128))
    const x = byId.get(d.entry), whole = x?.body ?? {}
    need(maybe(whole.question, 4096) && maybe(whole.recommendation, 4096))
    return { entry: d.entry, ...(x ? { seq: x.seq } : {}), question: whole.question ?? d.question, recommendation: whole.recommendation ?? d.recommendation, waiting: d.waiting_on,
      options: Array.isArray(x?.body.options) ? x.body.options.filter(o => text(o, 1024)).slice(0, 16) : [], ...source(x) }
  })
  // The brief keeps open decisions only. What was decided stays in the journal.
  const decided = journal.all.filter(x => x.kind === 'decision' && !superseded.has(x.id) && x.body.status === 'resolved')
    .map(x => {
      const b = x.body
      need(text(b.question, 4096) && text(b.resolution, 4096) && maybe(b.source, 1024))
      return { question: b.question, resolution: b.resolution, said: b.source, ...source(x) }
    }).reverse()
  let handoff
  if (brief.handoff) {
    const h = { ...brief.handoff, ...byId.get(brief.handoff.entry)?.body }
    need(text(h.from, 128) && text(h.next, 1024) && list(h.in_flight, 64) && list(h.questions, 64))
    handoff = { from: h.from, next: h.next, inFlight: h.in_flight ?? [], questions: h.questions ?? [], ...source(byId.get(h.entry)) }
  }
  const o = brief.omitted
  need(o && ['steps', 'assignments', 'decisions', 'handbacks'].every(k => Number.isSafeInteger(o[k])))
  return { voyage, revision: plan?.revision, steps, decisions, decided, handoff,
    omitted: o.steps + o.assignments + o.decisions + o.handbacks, partial: journal.partial }
}

// Every Voyage, most recently recorded first, and the one to show: the one asked
// for while it is listed, otherwise the newest.
async function choose(binding, slug = binding.voyage) {
  const { voyages } = await send(binding, 'voyage.list', {})
  need(Array.isArray(voyages) && voyages.length <= 1024)
  const all = voyages.map(summary)
  return { all, chosen: all.find(v => v.slug === slug) ?? all[0] }
}

const listed = all => all.map(v => ({ slug: v.slug, title: v.title, status: v.status, recorded: v.recorded }))

async function observe(binding, check, chosen) {
  if (chosen === undefined) chosen = (await choose(binding)).chosen
  if (!chosen) return { state: 'empty' }
  const [brief, journal] = await Promise.all([
    send(binding, 'voyage.brief', { voyage: chosen.slug }),
    entries(binding, chosen.slug),
  ])
  need(brief.voyage?.voyage === chosen.slug)
  return { state: 'ready', ...fold(summary(brief.voyage), brief, journal, check) }
}

function validate(cfg) {
  need(cfg && isAbsolute(cfg.cli) && /^[0-9a-f]{64}$/.test(cfg.cliHash) && isAbsolute(cfg.home) &&
    (cfg.repo === undefined || isAbsolute(cfg.repo)) && (cfg.voyage === undefined || /^[a-z0-9-]{1,64}$/.test(cfg.voyage)) &&
    (cfg.state === undefined || isAbsolute(cfg.state)))
  need(!daily(cfg.home))
  if (cfg.state !== undefined) {
    const info = fs.lstatSync(cfg.state)
    need(info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077) && fs.realpathSync(cfg.state) === cfg.state)
  }
  return cfg
}

async function open(pkg, handle, broadcast, options = {}) {
  const cfg = validate({ ...pkg.buildPlan.journal })
  const check = checker(cfg.repo)
  const poll = options.poll ?? POLL, recheck = options.recheck ?? RECHECK
  let closed = false, timer, view = null, last, generation = 0, whole = 0, wanted = cfg.voyage
  const Sitting = cfg.state === undefined ? undefined : require('./sitting.cjs')
  const sitting = Sitting?.open(cfg, {
    // The whole journal, as the observer, for the check that an answer is still wanted.
    read: voyage => entries(cfg, voyage).catch(error => { throw error instanceof Unreachable ? new Sitting.Offline() : error }),
    // A new record is read back at once; any other change only redraws.
    changed: state => { if (!closed) { broadcast('voyage-changed'); if (state === 'recorded') void refresh(true) } },
  })

  async function refresh(full = false) {
    clearTimeout(timer)
    const ticket = ++generation
    let next
    try {
      const read = new Date().toISOString()
      const { all, chosen } = await choose(cfg, wanted)
      // While the shown Voyage has nothing new, a poll is the one list read.
      if (!full && chosen && last?.state === 'ready' && Date.now() - whole < recheck &&
          chosen.slug === last.voyage.slug && chosen.through === last.voyage.through) {
        next = { ...last, read, voyages: listed(all) }
      } else {
        next = { ...(await observe(cfg, check, chosen ?? null)), read, voyages: listed(all) }
        whole = Date.now()
      }
    } catch (error) {
      // Keep the last view, marked with when it was read. Never blank a known record.
      const reason = error instanceof Unreachable ? 'unreachable' : error instanceof Outdated ? 'outdated' : 'unavailable'
      next = last ? { ...last, lost: reason } : { state: reason }
    }
    if (closed || ticket !== generation) return
    if (!next.lost && ['ready', 'empty'].includes(next.state)) last = next
    const changed = JSON.stringify({ ...view, read: 0 }) !== JSON.stringify({ ...next, read: 0 })
    view = next
    if (changed) broadcast('voyage-changed')
    // Once the Engine answers, held and unknown answers go again, each looked up first.
    if (sitting && !next.lost && next.state === 'ready') void sitting.resume()
    timer = setTimeout(refresh, poll)
  }

  handle('operator-read', () => view && { journal: sitting && view.state === 'ready'
    ? { ...view, sitting: sitting.view(view.voyage.slug) } : view })
  // Show another listed Voyage, in place.
  handle('journal-choose', async (sender, slug) => {
    need(typeof slug === 'string' && view?.voyages?.some(v => v.slug === slug))
    wanted = slug
    await refresh(true)
    return view?.state === 'ready' && view.voyage.slug === slug
  })
  if (sitting) handle('sitting-act', (sender, request) => {
    need(view?.state === 'ready')
    try { sitting.act(request, view) } catch (error) {
      // Said to the owner, who can shorten it. Nothing was written down.
      if (error instanceof Sitting.TooLong) return 'too-long'
      throw error
    }
    return true
  })
  await refresh()
  return {
    dismiss() {},
    refresh: () => refresh(true),
    sitting,
    async close() { closed = true; clearTimeout(timer); await sitting?.idle() },
  }
}

module.exports = { open, observe, validate, checker, daily }
