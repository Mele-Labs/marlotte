'use strict'
// View of a Voyage's journal, through the Engine's CLI alone.
// The packager pins the CLI and the Engine home. The renderer supplies nothing
// but which listed Voyage to show: no path, op, caller or input. Only the three
// journal reads and the Engine's status are sent from here, as an observer. A dedicated status stage
// also allows two fixed reads on an explicit request, never on every poll. The Engine grants every
// socket caller all permissions, so this allowlist, not the Engine, is what
// keeps these reads read only. The Sitting's three kinds of record are written by
// sitting.cjs alone, and its closing by voyage-close.cjs, only when enrolled with a place for pending actions.
const fs = require('node:fs')
const { isDeepStrictEqual } = require('node:util')
const os = require('node:os')
const { join, isAbsolute, sep } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const { planOf } = require('./sitting.cjs')
const { planPage } = require('./ship-search.cjs'), lines = require('./plan-lines.cjs')
const { inForce } = require('./quiz.cjs'), { between } = require('./moved.cjs')
const { asks, begun, still } = require('./plan-approval.cjs')
const decision = require('./decision-text.cjs')
const { resultsOf, shared, workOf } = require('./work.cjs'), { withQuestions } = require('./attention.cjs')
const acceptance = require('./acceptance.cjs')
const hold = require('./plan-hold.cjs'), voyageClose = require('./voyage-close.cjs')

const READS = new Set(['voyage.list', 'voyage.brief', 'voyage.entries', 'fleet.status'])
const CALLER = 'app:observer'
// Each read at the one version this host was built for. voyage.entries is at 2,
// which includes `return` entries; version 1 leaves them out.
const VERSION = { 'voyage.list': 1, 'voyage.brief': 1, 'voyage.entries': 2, 'fleet.status': 1 }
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
  const roster = binding.statusShip !== undefined && (op === 'catalogue.list' || op === 'crew.roles')
  need(READS.has(op) || roster)
  if (roster) need(isDeepStrictEqual(input, op === 'crew.roles' ? { scope: { ship: binding.statusShip } } : {}))
  const version = roster ? 1 : VERSION[op]
  need(digest(fs.readFileSync(binding.cli)) === binding.cliHash)
  return new Promise((resolve, reject) => {
    // Pinned, so a newer brief, list or entry page never arrives unannounced.
    execFile(binding.cli, ['--json', '--caller', CALLER, 'call', op, '--op-version', String(version), '--input', JSON.stringify(input)], {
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
        need(reply.ok === true && reply.receipt?.op === op && reply.receipt.v === version &&
          reply.receipt.caller?.kind === 'app' && reply.receipt.caller.id === 'observer' &&
          reply.result && typeof reply.result === 'object')
        if (roster) {
          const caller = reply.receipt.caller
          need(!reply.error && reply.receipt.outcome === 'ok' && caller.via === 'socket' &&
            !caller.authenticated && !caller.binding && !caller.owner_channel && !reply.receipt.owner_channel)
        }
        resolve(reply.result)
      } catch (e) { reject(e) }
    })
  })
}

function summary(v) {
  need(text(v.voyage, 64) && text(v.title, 1024) && maybe(v.goal, 4096) && text(v.scope, 128) &&
    ['open', 'held', 'done', 'archived'].includes(v.status) && LEVELS.includes(v.level) &&
    Number.isSafeInteger(v.through) && text(v.last_recorded_at, 64) &&
    (v.waiting === undefined || (Number.isInteger(v.waiting) && v.waiting >= 0 && v.waiting <= 0xffffffff)) &&
    (v.started === undefined || typeof v.started === 'boolean'))
  // `started` is optional until every Engine sends it; absent stays absent, never guessed.
  return { slug: v.voyage, title: v.title, goal: v.goal, scope: v.scope, status: v.status,
    ...(v.waiting === undefined ? {} : { waiting: v.waiting }),
    level: v.level, through: v.through, recorded: v.last_recorded_at,
    ...(v.started === undefined ? {} : { started: v.started }) }
}

function entry(x) {
  need(x && text(x.id, 128) && Number.isSafeInteger(x.seq) && text(x.kind, 32) && x.body &&
    typeof x.body === 'object' && LEVELS.includes(x.level) && ['asserted', 'authenticated'].includes(x.trust) &&
    text(x.caller, 200) && text(x.occurred_at, 64) && text(x.recorded_at, 64) &&
    maybe(x.supersedes, 128) && list(x.refs, 64))
  for (const r of x.refs ?? [])
    need(['commit', 'branch', 'file', 'pr', 'url', 'request', 'receipt'].includes(r.kind) && text(r.id, 2048) &&
      (r.sha256 === undefined || /^[0-9a-f]{64}$/.test(r.sha256)))
  return x
}

async function entries(binding, voyage) {
  const all = [], pages = []
  let after
  do {
    const page = await send(binding, 'voyage.entries', { voyage, limit: PAGE, ...(after === undefined ? {} : { after }) })
    need(Array.isArray(page.entries) && page.entries.length <= PAGE)
    pages.push(page)
    all.push(...page.entries.map(entry))
    need(page.next_after === undefined || (Number.isSafeInteger(page.next_after) && page.next_after > (after ?? -1)))
    after = page.next_after
  } while (after !== undefined && all.length < MAX_ENTRIES)
  return { all, pages, partial: after !== undefined }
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
      if (cache.get(ref.id)?.key !== key) cache.set(ref.id, { key, sha: digest(fs.readFileSync(real)) })
      return cache.get(ref.id).sha === ref.sha256 ? 'matches' : 'changed'
    } catch { return 'missing' }
  }
  // A file in the bound repository is shown by its path inside it.
  // The actual digest stays in the main process, including for a mismatch.
  check.observed = ref => [ref.hash, ['matches','changed'].includes(ref.hash) ? cache.get(ref.id)?.sha : undefined]
  check.forget = ids => { for (const id of ids) cache.delete(id) }
  check.media = require('./result-media.cjs').open(repo)
  check.label = ref => ref.kind === 'file' && root && ref.id.startsWith(root + sep) ? ref.id.slice(root.length + 1) : undefined
  return check
}

// A role's own session is named with its Ship, `agent:first-mate@marlotte`. It is still that role.
const who = caller => caller.slice(caller.indexOf(':') + 1).replace(/@[a-z0-9-]+$/, '')
const refs = (rs, check) => (rs ?? []).map(r => ({ kind: r.kind, id: r.id, label: check.label?.(r),
  ...(r.sha256 ? { sha256: r.sha256, hash: check(r) } : {}) }))

// The Engine's brief says what is current. Entries add who recorded each part
// and the evidence behind it, looked up by the ids the brief names. The brief
// shortens text to fit 8 KB; the entry it names has it whole.
function fold(voyage, brief, journal, check) {
  const byId = new Map(journal.all.map(x => [x.id, x]))
  const superseded = new Set(journal.all.map(x => x.supersedes).filter(Boolean))
  // `by` is always who recorded the entry. What an entry's body says about who did
  // the work (run_by, accepted_by) is a claim and keeps its own field. The owner is named only for their own press here
  // (acceptance.cjs): `outside` is one recorded under their name without it.
  const people = acceptance.people(check.pressed)
  const source = x => x ? { level: x.level, by: people.by(x), agent: x.caller.startsWith('agent:'), at: x.recorded_at, ...(people.outside(x) ? { outside: true } : {}) } : { level: null }
  const latest = (kind, test) => journal.all.filter(x => x.kind === kind && !superseded.has(x.id) && test(x.body)).at(-1)

  // What the owner pressed in this app stands, whatever another program recorded under their name after it.
  const ruled = (kind, test) => {
    const own = check.pressed ? journal.all.filter(x => x.kind === kind && check.pressed(x)) : []
    return own.filter(x => test(x.body) && !own.some(y => y.supersedes === x.id)).at(-1) ?? latest(kind, test)
  }

  // What stands accepted, and of which result (acceptance.cjs).
  const work = acceptance.open(journal.all, check.pressed && { pressed: check.pressed, saw: check.saw })
  const taken = got => ({ acceptedBy: people.named(got.record.body.accepted_by, got.record), judgment: got.record.body.judgment, ...source(got.record), ...(got.own ? { own: true } : {}) })

  // Listed only for a handback that names pictures or videos.
  const media = back => {
    const rows = check.media?.list(voyage.slug, { entry: back.id, refs: back.refs })
    return rows?.length ? { media: rows } : {}
  }

  // One handback as it is shown, with the owner's send-back of it when it has one.
  function handed(back) {
    need(text(back.body.outcome) && list(back.body.claims, 64) && list(back.body.commits, 64))
    const returned = ruled('return', r => r.handback === back.id), work = check.work?.of(back.refs, back.id)
    if (returned) need(text(returned.body.reason))
    return { entry: back.id, seq: back.seq, outcome: back.body.outcome, claims: back.body.claims ?? [], commits: back.body.commits ?? [],
      refs: refs((back.refs ?? []).filter(r => !workOf([r])), check), ...media(back), ...(work ? { work } : {}), ...source(back),
      ...(returned ? { returned: { reason: returned.body.reason, ...source(returned), ...(returned.caller === acceptance.OWNER && !check.pressed?.(returned) ? { outside: true } : {}) } } : {}) }
  }

  function assignment(id, step) {
    const x = byId.get(id)
    if (!x) return undefined
    const b = x.body
    need(text(b.step, 4096) && b.holder && text(b.holder.role, 128) && maybe(b.holder.alias, 128) &&
      maybe(b.holder.provider, 128) && maybe(b.holder.harness, 128) && maybe(b.branch, 256))
    const got = work.of(id), back = work.newest(id)
    if (got) need(text(got.record.body.accepted_by, 128) && text(got.record.body.judgment))
    // Accepted for what the step no longer says, so it waits for them again.
    const old = step && !journal.partial ? work.reworded(step, id) : undefined, claim = work.claimed(id), { why, reworded } = step && planEntry && !journal.partial ? work.result(step) : {}, redo = why && work.redo(step)
    // What was accepted before this: an earlier result of the same work, even one corrected since, or of the step's work before it.
    const prior = got || !step ? undefined : live.filter(a => a.body.step === b.step && a.seq < x.seq).map(a => work.of(a.id)).findLast(g => g?.on)
    const past = got ? got.covers && !old && !redo ? undefined : got : prior
    const backs = journal.all.filter(h => h.kind === 'handback' && h !== back && (h === past?.on || (!superseded.has(h.id) && h.body.assignment === id)))
    const checks = journal.all.filter(v => v.kind === 'verification' && v.body.assignment === id && !superseded.has(v.id))
      .map(v => {
        const c = v.body
        need(text(c.run_by, 128) && text(c.candidate, 128) && text(c.command, 2048) &&
          Number.isSafeInteger(c.exit_code) && typeof c.independent === 'boolean')
        return { entry:v.id, ranBy: people.named(c.run_by, v), candidate: c.candidate, command: c.command, exit: c.exit_code,
          independent: c.independent, refs: refs(v.refs, check), ...source(v) }
      }).reverse()
    const named = [...(b.branch ? [{ kind: 'branch', id: b.branch }] : []), ...(back?.body.commits ?? []).map(c => ({ kind: 'commit', id: c })),
      ...(back?.refs ?? []), ...checks.flatMap(c => c.refs)]
    const opens = Object.fromEntries(named.map(r => [r.kind + ' ' + r.id, check.opener?.ticket(r.kind, r.id)]).filter(x => x[1]))
    return {
      ...(Object.keys(opens).length ? { opens } : {}),
      entry: id, step: b.step, holder: b.holder, branch: b.branch, failed: outweighing(x), ...source(x),
      ...({ changed: { changed: true }, unknown: { unknown: true } }[basis(x)]),
      handback: back && handed(back),
      // What came before it for the same work, oldest first.
      ...(backs.length ? { before: backs.map(handed) } : {}),
      checks,
      accepted: got?.covers && !old && !redo ? taken(got) : undefined,
      // Who says the owner accepted this, with no press of theirs here.
      ...(claim && !(got?.own && got.covers) ? { claimed: source(claim) } : {}),
      // The Engine takes no send-back of this work any more.
      ...(back && work.final(id) ? { final: true } : {}), ...(redo ? { redo, ...(why === 'plan' ? { stays: true } : {}) } : reworded ? { reworded: true } : {}),
      // Accepted, and reported again since, or its step reworded: `asked` is what it was accepted for.
      ...(back && past ? { acceptedBefore: { ...taken(past), ...(past.on ? { handback: past.on.id } : {}), ...(old ? { asked: { title: old.title, outcome: old.outcome, ...(old.lines ? { lines: old.lines } : {}) } } : {}) } } : {}),
    }
  }

  need(Array.isArray(brief.assignments) && Array.isArray(brief.decisions) && Array.isArray(brief.handbacks))
  const plan = brief.plan
  if (plan) need(text(plan.entry, 128) && Number.isSafeInteger(plan.revision) && Array.isArray(plan.steps) && plan.steps.length <= 256)
  const planEntry = plan && byId.get(plan.entry)
  const planned = planEntry?.body.steps ?? plan?.steps ?? []
  need(Array.isArray(planned) && planned.length <= 256)
  // An assignment names only its step's ID, which a later plan can give another outcome or
  // retire. What it was for is that step in the plan in force when it was recorded. No other
  // plan, earlier or later, says.
  const plans = journal.all.filter(x => x.kind === 'plan' && Array.isArray(x.body.steps))
  const stepIn = (p, id) => p?.body.steps.find(s => s?.id === id)
  const replacedAt = new Map()
  for (const x of journal.all) if (x.supersedes && !replacedAt.has(x.supersedes)) replacedAt.set(x.supersedes, x.seq)
  const assignedFor = x => stepIn(plans.filter(p => p.seq < x.seq && !(replacedAt.get(p.id) < x.seq))
    .reduce((a, b) => a && a.body.revision > b.body.revision ? a : b, undefined), x.body.step)
  // How an assignment stands to its step as the plan states it now, by outcome or, with none
  // recorded, by title. `unknown` when the record can't say: nothing states what it was for,
  // the newest entries weren't read, or only the brief's words are known, which it may have cut.
  function basis(x) {
    const now = planned.find(s => s?.id === x.body.step), was = assignedFor(x)
    if (planEntry && !now) return 'retired'
    if (!planEntry || journal.partial || !was) return 'unknown'
    return (now.outcome ? was.outcome === now.outcome : !was.outcome && was.title === now.title) ? 'same' : 'changed'
  }
  const live = journal.all.filter(x => x.kind === 'assignment' && !superseded.has(x.id))
  // The assignment that decides a step: the newest not known to be for an earlier outcome,
  // or the newest of all. Whether an older one was checked, accepted or still waits on the
  // owner says nothing about it. One the brief names whose entry wasn't read is newer still.
  function deciding(step) {
    const unread = brief.assignments.find(a => a.step === step && !byId.has(a.entry))
    return unread?.entry ?? (journal.partial || !planEntry ? live.findLast(x => x.body.step === step) : work.deciding(step))?.id
  }
  // The failed check that outweighs an assignment's newest independent pass: any newer
  // failure, whoever ran it, of this work or of other work for the same step that isn't known
  // to be for another outcome. An independent pass of the same assignment since then clears it.
  function outweighing(x) {
    const checks = a => journal.all.filter(v => v.kind === 'verification' && v.body.assignment === a.id && !superseded.has(v.id))
    const passed = a => {
      const own = [a.body.holder.role, who(latest('handback', h => h.assignment === a.id)?.caller ?? '')]
      return checks(a).filter(v => v.body.exit_code === 0 && v.body.independent && ![v.body.run_by, who(v.caller)].some(r => own.includes(r))).at(-1)?.seq
    }
    const since = passed(x)
    if (since === undefined) return undefined
    const failure = live.filter(a => a.id === x.id || (a.body.step === x.body.step && ['same', 'unknown'].includes(basis(a))))
      .flatMap(a => checks(a).filter(v => v.body.exit_code !== 0 && v.seq > Math.max(since, passed(a) ?? 0)))
      .sort((a, b) => a.seq - b.seq).at(-1)
    return failure && { ranBy: people.named(failure.body.run_by, failure), other: failure.body.assignment !== x.id, ...source(failure) }
  }
  const steps = shared(planned.map(s => {
    need(text(s.id, 128) && text(s.title, 1024) && maybe(s.outcome, 4096) && maybe(s.role, 128) && list(s.needs, 64) &&
      ['waiting', 'queued', 'running', 'done', 'failed', 'held'].includes(s.status))
    return { id: s.id, title: s.title, outcome: s.outcome, role: s.role, ...(s.needs?.length ? { needs: [...s.needs] } : {}), status: s.status, ...(work.again(s) ? { again: true } : {}), ...(s.status === 'held' && hold.why(planEntry, s.id) ? { hold: hold.why(planEntry, s.id) } : {}), ...(planEntry && (its => its && { lines: its })(lines.on(planEntry, s).lines)), ...source(planEntry),
      // Nothing is called accepted from a journal read in part.
      ...(planEntry && !journal.partial && work.step(s) ? { accepted: true } : {}),
      assignment: assignment(deciding(s.id), s) }
  }), h => resultsOf(journal.all, byId.get(byId.get(h.entry)?.body.assignment)?.body.step))
  // Assignments that decide no step above: the step was retired, changed or assigned again, or
  // the brief left it out. Each keeps its record, and none counts toward a step. `step` is the
  // plan's step it was for, whose page has its handback as history: nobody accepts or sends that back any more.
  // `replaced` says when the step was given out again, where that is known.
  // A journal read in part may miss its acceptance, so then only the brief says it belongs there.
  const shown = new Set(steps.map(s => s.assignment?.entry))
  const earlier = live.filter(x => !shown.has(x.id))
    .map(x => {
      const on = steps.some(s => s.id === x.body.step), next = live.find(y => y.body.step === x.body.step && y.seq > x.seq)
      return { title: assignedFor(x)?.title ?? x.body.step, retired: basis(x) === 'retired',
        assignment: { ...assignment(x.id), ...(on ? { replaced: next ? { at: next.recorded_at } : {} } : {}) },
        ...(on && (!journal.partial || brief.assignments.some(a => a.entry === x.id)) ? { step: x.body.step } : {}) }
    })
    .reverse()
  for (const x of earlier) need(text(x.title, 4096))
  const decisions = brief.decisions.map(d => {
    need(text(d.entry, 128) && text(d.question, 4096) && maybe(d.recommendation, 4096) && maybe(d.waiting_on, 128))
    const x = byId.get(d.entry), whole = x?.body ?? {}
    need(maybe(whole.question, 4096) && maybe(whole.recommendation, 4096))
    const about = x && !journal.partial ? planOf(x, journal.all) : undefined
    return { entry: d.entry, ...(x ? { seq: x.seq } : {}), question: whole.question ?? d.question, recommendation: whole.recommendation ?? d.recommendation, waiting: d.waiting_on,
      options: Array.isArray(x?.body.options) ? x.body.options.filter(o => text(o, 1024)).slice(0, 16) : [], ...source(x),
      // Which plan it asks about can't be told from a journal read in part.
      ...(about ? { plan: about } : {}) }
  })
  // The brief keeps open decisions only. What was decided stays in the journal.
  const decided = journal.all.filter(x => x.kind === 'decision' && !superseded.has(x.id) && x.body.status === 'resolved')
    .map(x => {
      const b = x.body
      need(text(b.question, 4096) && text(b.resolution, 4096) && maybe(b.source, 1024))
      // The plan its question named, as an answer can be recorded just as that plan is replaced.
      const question = journal.partial ? undefined : byId.get(x.supersedes), named = question && planOf(question, journal.all)
      // A plan recorded again only because a step moved on is the same plan.
      const about = named && asks(question) && !named.current && !named.missing && planEntry && still(journal.all, byId.get(named.entry), planEntry) ? { entry: named.entry, revision: named.revision, current: true } : named
      // Which of the question's options was chosen, and the words beside it, when the question offered any.
      const options = decision.optionsOf(x, y => byId.get(y.supersedes)), { choice, words } = decision.readAnswer(options, b.resolution)
      return { entry: x.id, question: b.question, resolution: b.resolution, ...(options ? { answer: { ...(choice ? { choice } : {}), ...(words ? { words } : {}) } } : {}), said: b.source, ...source(x), ...(x.supersedes ? { asked: x.supersedes } : {}), ...(about ? { plan: about } : {}) }
    }).reverse()
  let handoff
  if (brief.handoff) {
    const h = { ...brief.handoff, ...byId.get(brief.handoff.entry)?.body }
    need(text(h.from, 128) && text(h.next, 1024) && list(h.in_flight, 64) && list(h.questions, 64))
    const wrote = byId.get(h.entry)
    handoff = { from: wrote ? people.named(h.from, wrote) : h.from, next: h.next, inFlight: h.in_flight ?? [], questions: h.questions ?? [], ...source(byId.get(h.entry)) }
  }
  const o = brief.omitted
  need(o && ['steps', 'assignments', 'decisions', 'handbacks'].every(k => Number.isSafeInteger(o[k])))
  const page = planPage(planEntry)
  return { voyage, ...(journal.partial ? {} : voyageClose.shown(journal.all, source)), revision: plan?.revision, ...(page ? { page } : {}), steps, earlier, decisions, decided, handoff,
    omitted: o.steps + o.assignments + o.decisions + o.handbacks, partial: journal.partial }
}

// Every Voyage, most recently recorded first, and the one to show: the one asked
// for while it is listed, otherwise the newest still under way.
async function choose(binding, slug = binding.voyage) {
  const { voyages } = await send(binding, 'voyage.list', {})
  need(Array.isArray(voyages) && voyages.length <= 1024)
  const all = voyages.map(summary)
  return { all, chosen: all.find(v => v.slug === slug) ?? all.find(v => v.status === 'open') ?? all[0] }
}

// `oldest` is only for a Voyage not shown; the one shown has its decisions in full.
const listed = (all, oldest = () => null) => all.map(v => ({ slug: v.slug, title: v.title, scope: v.scope, status: v.status, recorded: v.recorded,
  ...(v.waiting === undefined ? {} : { waiting: v.waiting }),
  ...(v.started === undefined ? {} : { started: v.started }),
  ...(oldest(v) ? { oldest: oldest(v) } : {}) }))

// What a list row and a brief must agree on to be the same record of the same Voyage.
const mark = v => JSON.stringify([v.slug, v.scope, v.through, v.recorded, v.waiting])

// The oldest question waiting on the owner in a listed Voyage, in the brief's own words.
// The brief lists open decisions newest first and leaves out the oldest first, so once it
// left any out the oldest isn't known: null, and the count stands alone. A brief that
// disagrees with the list, or can't be read, throws. No entry ID is kept, so nothing here
// can be answered.
function oldestAsk(v, brief) {
  need(brief?.voyage && mark(summary(brief.voyage)) === mark(v))
  const { decisions, omitted } = brief
  need(Array.isArray(decisions) && decisions.length <= 256 && Number.isSafeInteger(omitted?.decisions) && omitted.decisions >= 0)
  for (const d of decisions) need(d && text(d.entry, 128) && text(d.question, 4096) && maybe(d.recommendation, 4096) && maybe(d.waiting_on, 128))
  if (omitted.decisions) return null
  const mine = decisions.filter(d => d.waiting_on === 'owner')
  need(mine.length === v.waiting)
  const { question, recommendation } = mine.at(-1)
  return decision.legible(question) ? { question, ...(decision.legible(recommendation) ? { recommendation } : {}) } : null
}

// Only main sees this evidence. A readable journal may combine two reads
// that raced a write. Such a projection cannot authorize a review.
const consistent = new WeakMap()
const consistentReports = new WeakSet()
const checkArchives = new WeakMap()
const journals = new WeakMap() // validated steps → the whole journal they were read from
const messageSteps = new WeakMap() // validated steps → immutable plan entry, or null when unplanned
// Reuse the observer's read. Only display text crosses to the renderer.
// Never derive a destination or runnable action from a historical reference.
function pastRecord(slug, brief, pages) {
  const detail = require('./past-voyages.cjs').detail(slug, { brief, pages })
  if (!detail.record.complete) return null
  return require('./past-voyages.cjs').history(detail)
}

// The Engine trims the tail of each brief list to fit its byte budget.
// For conversation scope only, account for each trimmed row against a
// complete, ordered journal at the same revision. Never infer a missing
// decision, or use this reconstruction to grant review or execution.
function reconcilesWork(brief, all) {
  const o = brief.omitted
  if (!brief.plan || o.decisions !== 0 || Object.values(o).some(n=>!Number.isSafeInteger(n) || n < 0)) return false
  const replaced = new Set(all.map(x=>x.supersedes).filter(Boolean))
  const positions = new Map(all.map(x=>[x.id,x.seq]))
  if (all.some(x=>x.supersedes && !(positions.get(x.supersedes)<x.seq))) return false
  const live = all.filter(x=>!replaced.has(x.id)).reverse()
  const plans = live.filter(x=>x.kind==='plan')
  const latest = plans.reduce((a,x)=>!a || x.body.revision>a.body.revision ? x : a, null)
  if (latest?.id!==brief.plan.entry || latest.body.revision!==brief.plan.revision ||
      !Array.isArray(latest.body.steps) || new Set(latest.body.steps.map(x=>x.id)).size!==latest.body.steps.length) return false
  const accepted = new Set(live.filter(x=>x.kind==='acceptance').map(x=>x.body.assignment))
  const assignments = live.filter(x=>x.kind==='assignment')
  const ids = new Set(assignments.map(x=>x.id))
  const reports = live.filter(x=>x.kind==='handback')
  if (reports.some(x=>!ids.has(x.body.assignment) || positions.get(x.body.assignment)>=x.seq)) return false
  // A-009 brief v1 cuts labels at 80 Unicode scalar values. Compare
  // the exact projection only after the immutable entry ID matches.
  const label = word => [...word].length > 80 ? [...word].slice(0,79).join('')+'…' : word
  const same = (rows,short,n,match) => rows.length===short.length+n && short.every((x,i)=>match(rows[i],x))
  return same(latest.body.steps,brief.plan.steps,o.steps,(x,y)=>x.id===y.id && x.status===y.status) &&
    same(assignments.filter(x=>!accepted.has(x.id)),brief.assignments,o.assignments,
      (x,y)=>x.id===y.entry && label(x.body.step)===y.step && label(x.body.holder.role)===y.holder?.role) &&
    same(reports,brief.handbacks,o.handbacks,(x,y)=>x.id===y.entry && x.body.assignment===y.assignment) &&
    same(live.filter(x=>x.kind==='decision' && x.body.status==='requested'),brief.decisions,0,(x,y)=>x.id===y.entry)
}

// A prerequisite describes the plan. It cannot establish why a step paused.
function projectPrerequisites(brief, all, steps) {
  if (!brief.plan || !steps.some(s=>s.status==='held')) return
  const replaced = new Set(all.map(x=>x.supersedes))
  const plans = all.filter(x=>x.kind==='plan' && !replaced.has(x.id))
  const plan = plans.find(x=>x.id===brief.plan.entry)
  if (!plan || plans.some(x=>x!==plan && !(x.body.revision<brief.plan.revision))) return
  const rows = plan.body.steps
  if (!Array.isArray(rows) || rows.length!==brief.plan.steps.length+brief.omitted.steps ||
      !brief.plan.steps.every((s,i)=>s?.id===rows[i]?.id && s?.status===rows[i]?.status)) return
  const graph = new Map(rows.map(s=>[s.id,s.needs ?? []]))
  if (graph.size!==rows.length) return
  const seen = new Set(), path = new Set()
  function valid(id) {
    if (seen.has(id)) return true
    const deps = graph.get(id)
    if (!deps || path.has(id) || new Set(deps).size!==deps.length) return false
    path.add(id)
    if (!deps.every(valid)) return false
    path.delete(id)
    seen.add(id)
    return true
  }
  if (!rows.every(s=>valid(s.id))) return
  for (const s of steps) if (s.status==='held' && graph.get(s.id).length)
    s.requires = [...graph.get(s.id)]
}

async function observe(binding, check, chosen, proof) {
  if (chosen === undefined) chosen = (await choose(binding)).chosen
  if (!chosen) return { state: 'empty' }
  const [brief, journal] = await Promise.all([
    send(binding, 'voyage.brief', { voyage: chosen.slug }),
    entries(binding, chosen.slug),
  ])
  need(brief.voyage?.voyage === chosen.slug)
  const v = summary(brief.voyage)
  await check.opener?.find(journal.all.flatMap(x => [...(x.refs ?? []),
    ...(x.kind === 'assignment' && typeof x.body.branch === 'string' ? [{ kind: 'branch', id: x.body.branch }] : []),
    ...(x.kind === 'handback' && Array.isArray(x.body.commits) ? x.body.commits.filter(c => typeof c === 'string').map(id => ({ kind: 'commit', id })) : [])]))
  await check.work?.find(journal.all.filter(x => x.kind === 'handback'))
  const result = { state:'ready', ...fold(v, brief, journal, check) }
  const all = journal.all
  if (!journal.partial) journals.set(result.steps, all)
  if (v.status === 'done' || v.status === 'archived') {
    result.past = null
    if (!journal.partial && mark(chosen) === mark(v) && chosen.status === v.status) {
      try { result.past = pastRecord(v.slug, brief, journal.pages) }
      catch { /* Never let an unreadable historical entry block navigation. */ }
    }
  }
  if (binding.visuals && !journal.partial && mark(chosen)===mark(v) &&
      all.length===brief.voyage.entries && all.at(-1)?.seq===v.through)
    result.visuals=require('./visual-evidence.cjs').list(binding,v.slug,all)
  // Entry sequences are global, so gaps between consecutive entries are valid.
  if (!journal.partial && mark(chosen) === mark(v) && chosen.status === v.status &&
      all.length === brief.voyage.entries && all.at(-1)?.seq === v.through &&
      new Set(all.map(x=>x.id)).size === all.length &&
      all.every((x,i)=>x.voyage === v.slug && x.seq > (all[i-1]?.seq ?? 0)) &&
      (brief.plan ? all.some(x=>x.kind === 'plan' && x.id === brief.plan.entry && x.body.revision === result.revision)
        : !all.some(x=>x.kind === 'plan'))) {
    if (!Object.values(brief.omitted).every(n=>n === 0)) {
      if (result.omitted>0 && reconcilesWork(brief,all)) {
        projectPrerequisites(brief,all,result.steps)
        result.reconciled = true
        messageSteps.set(result.steps,brief.plan?.entry ?? null)
      }
      return result
    }
    // The brief includes earlier unaccepted assignments, even on a retired
    // step. Validate their records too, without treating them as current work.
    const records = new Map(all.map(x=>[x.id,x]))
    if (brief.handbacks.every(h=>{
      const x = records.get(h.entry)
      return x?.kind === 'handback' && x.body.assignment === h.assignment
    }) && brief.assignments.every(a=>{
      const x = records.get(a.entry)
      return x?.kind === 'assignment' && x.body.step === a.step && x.body.holder?.role === a.holder?.role
    })) messageSteps.set(result.steps,brief.plan?.entry ?? null)
    if (!brief.plan) return result
    projectPrerequisites(brief,all,result.steps)
    for (const row of result.steps) {
      const a = row.assignment
      if (!a) continue
      if (a.handback && (a.accepted || a.handback.returned ||
          brief.handbacks.some(h => h.assignment === a.entry && h.entry === a.handback.entry)))
        consistentReports.add(a)
      if (binding.pilot && a.holder.role==='engineer' && all.some(x=>x.key?.startsWith('private-check-'+a.entry+'-'))) {
        try {
          const archive=proof.archivedChecks(binding.repo,all,a.entry)
          if (archive.length) checkArchives.set(a,archive)
        } catch {
          row.checkHistoryUnavailable=true
          continue
        }
      }
      const candidates = brief.assignments.filter(x=>x.step === row.id)
      if (candidates.length === 1 && candidates[0].entry === a.entry &&
          candidates[0].holder?.role === a.holder.role && candidates[0].last_kind === 'assignment' &&
          !a.checks.length && !brief.handbacks.some(h=>h.assignment === a.entry))
        consistent.set(a,all.find(x=>x.id === a.entry && x.kind === 'assignment')?.body)
    }
  }
  return result
}

function validate(cfg) {
  need(cfg && isAbsolute(cfg.cli) && /^[0-9a-f]{64}$/.test(cfg.cliHash) && isAbsolute(cfg.home) &&
    (cfg.repo === undefined || isAbsolute(cfg.repo)) && (cfg.voyage === undefined || /^[a-z0-9-]{1,64}$/.test(cfg.voyage)) &&
    (cfg.state === undefined || isAbsolute(cfg.state)))
  need(!daily(cfg.home))
  if (cfg.statusShip !== undefined) need(typeof cfg.statusShip === 'string' &&
    /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(cfg.statusShip) &&
    !cfg.state && !cfg.crew && !cfg.pilot && !cfg.visuals)
  if (cfg.state !== undefined) {
    const info = fs.lstatSync(cfg.state)
    need(info.isDirectory() && info.uid === process.getuid() && !(info.mode & 0o077) && fs.realpathSync(cfg.state) === cfg.state)
  }
  return cfg
}

function reviewKey({closed,view,wanted,cfg,enrollment,consistent},step,entry,role) {
  if (closed || view?.state !== 'ready' || view.lost || view.partial || view.omitted ||
      view.voyage.status !== 'open' || (wanted && wanted !== view.voyage.slug) ||
      !Number.isSafeInteger(view.revision)) return
  const matches = view.steps.filter(row => row.id === step)
  if (matches.length !== 1) return
  const row = matches[0], a = row.assignment
  if (row.status !== 'running' || !consistent.has(a) || a.entry !== entry || a.holder.role !== role ||
      a.step !== step || a.changed || a.unknown || a.accepted || a.handback) return
  return digest(JSON.stringify([cfg.home,enrollment?.ship,view.voyage.slug,view.voyage.scope,
    view.revision,step,row.title,row.outcome,entry,a.holder,a.branch]))
}

// Fixed in-memory transitions. Neither live assignments nor source are inputs.
// Use a separate consistency map so no fixture can authorize a real review.
function trialRecipe() {
  return digest(JSON.stringify([process.versions.electron??'',process.versions.node,
    process.versions.v8,String(digest),String(reviewKey),String(assignmentTrial)]))
}
function assignmentTrial() {
  const assignment={entry:'one',step:'edit',holder:{role:'engineer'}}
  const row={id:'edit',title:'Review',status:'running',assignment}
  const next={...assignment,entry:'two'}
  const view={state:'ready',revision:1,voyage:{slug:'test',scope:'ship',status:'open'},steps:[row]}
  const context={closed:false,wanted:'test',view,cfg:{home:'fixture'},enrollment:{ship:'demo'},
    consistent:new WeakMap([[assignment,true],[next,true]])}
  const key=(changes={},entry='one')=>reviewKey({...context,view:{...view,...changes}},'edit',entry,'engineer')
  const original=key()
  const swapped={steps:[{...row,assignment:next}]}
  const replacement=key(swapped,'two')
  const cases=[!!original && original===key(),key(swapped)===undefined,
    !!replacement && replacement!==original,key({revision:2})!==original,
    key({lost:'unreachable'})===undefined,key({steps:[row,row]})===undefined]
  return {recipe:trialRecipe(),cases}
}

async function open(pkg, handle, broadcast, options = {}) {
  const cfg = validate({ ...pkg.buildPlan.journal })
  const enrollment = cfg.pilot ?? cfg.crew
  // Only the trusted host can supply a reader. Pin its scope before any I/O.
  const source = options.conversationSource === undefined ? null : Object.freeze({...options.conversationSource})
  if (source) need(!cfg.statusShip && !cfg.visuals && typeof source.read === 'function' &&
    typeof source.ship === 'string' && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(source.ship) &&
    (!enrollment || enrollment.ship === source.ship) && cfg.voyage && source.voyage === cfg.voyage)
  if (cfg.pilot) {
    need(!cfg.crew && !cfg.state && cfg.pilot.ship === 'demo' && cfg.voyage === 'review-changes' &&
      /^\/private\/tmp\/d21-crew-[\w-]+\/home$/.test(cfg.home) && cfg.repo === join(cfg.home,'..','repo'))
    require('./crew-state.cjs').verify({...cfg.pilot,home:cfg.home,repo:cfg.repo})
  }
  const proof = cfg.pilot && options.evidence?.(cfg)
  const check = checker(cfg.repo)
  check.opener = require('./evidence-files.cjs').open(cfg.repo, options.openPath)
  const poll = options.poll ?? POLL, recheck = options.recheck ?? RECHECK
  let closed = false, timer, view = null, last, generation = 0, whole = 0, wanted = cfg.voyage
  // Local draft identity only. A role conversation is still Ship-wide. Never
  // send this key, the assignment or evidence to the provider as message text.
  function workKey() {
    if (closed || view?.state !== 'ready' || view.lost || view.partial || (view.omitted && !view.reconciled) ||
        view.voyage.status !== 'open' || (wanted && wanted !== view.voyage.slug)) return
    if (!messageSteps.has(view.steps)) return
    const steps = view.steps.map(s=>{
      const a = s.assignment, h = a?.handback
      return [s.id,s.status,a?.entry,h?.entry,h?.commits,!!h?.returned,!!a?.accepted]
    })
    return createHash('sha256').update(JSON.stringify([view.voyage.slug,view.revision,messageSteps.get(view.steps),steps])).digest('hex')
  }
  // A one-step plan shares the Voyage exchange. On longer plans the
  // same role can be discussing more than one step in the same session.
  const stepKey = (key,id) => digest(JSON.stringify([key,id]))
  function matchesWork(key) {
    const current=workKey()
    return !!current && (key===current || (view.steps.length>1 &&
      view.steps.some(row=>key===stepKey(current,row.id))))
  }
  // The oldest question in each other Voyage, kept in memory while its list row is unchanged.
  let rows = [], peeking = false
  const asks = new Map()
  const oldest = shown => v => {
    const kept = asks.get(v.slug)
    return v.slug !== shown && v.waiting > 0 && kept?.mark === mark(v) ? kept.ask : null
  }
  const Sitting = cfg.state === undefined ? undefined : require('./sitting.cjs')
  const sitting = Sitting?.open(cfg, {
    // The whole journal, as the observer, for the check that an answer is still wanted.
    read: voyage => entries(cfg, voyage).catch(error => { throw error instanceof Unreachable ? new Sitting.Offline() : error }),
    // A new record is read back at once, and so is what made an answer stale; any other change only redraws.
    changed: (state, voyage) => { if (!closed) { broadcast('voyage-changed'); quiz.moved([voyage]); if (state === 'recorded' || state === 'stale') void readBack() } },
  })

  // The journals a quiz can be in, other than the one on screen: each as it was at its row's `mark`.
  const others = new Map()
  const quiz = Sitting && require('./quiz.cjs').open({ sitting, stands: (slug, steps) => handover ? handover.steps(slug, steps) : steps, changed: () => { if (!closed) broadcast('voyage-changed') },
    gone: (slug, since) => ['ready', 'empty'].includes(view?.state) && !view.lost && view.read > since && !rows.some(v => v.slug === slug),
    voyages: () => view?.state === 'ready' ? [...new Set([view.voyage, ...rows].filter(v => v.status === 'open').map(v => v.slug))] : [],
    now: slug => {
      if (view?.state !== 'ready') return
      if (!slug || slug === view.voyage.slug) return { view, all: journals.get(view.steps) }
      const row = rows.find(v => v.slug === slug), all = others.get(slug)?.all
      return row && { all, view: { state: 'ready', voyage: row, steps: [], earlier: [], lost: view.lost, decisions: (all ?? []).filter(x => x.kind === 'decision' && x.body.status === 'requested' && !all.some(y => y.supersedes === x.id))
        .map(x => ({ entry: x.id, question: x.body.question, options: x.body.options ?? [], waiting: x.body.waiting_on })) } }
    } })
  if (sitting) Object.assign(check, { pressed: sitting.pressed, saw: sitting.saw })
  const rulings = Sitting && require('./rulings.cjs').open({ pressed: sitting.pressed, saw: sitting.saw, told: entry => sitting.told(entry), blank: sitting.blank, changed: () => { if (!closed) broadcast('voyage-changed') },
    now: () => view?.state === 'ready' && view.voyage.status === 'open' ? { slug: view.voyage.slug, title: view.voyage.title, all: journals.get(view.steps) } : undefined,
    read: async voyage => { need(!closed); const { all, partial } = await entries(cfg, voyage); return partial ? undefined : all } })
  const handover = rulings && require('./handover.cjs').open({ ...sitting.lets, every: rulings.every, closed: rulings.closed, unread: rulings.unread, row: rulings.row, read: rulings.read, pressed: sitting.pressed, saw: sitting.saw, log: require('./merge.cjs').log(cfg.crew?.hostDir ?? cfg.state), mayMerge: () => view?.state === 'ready' && !view.lost, changed: () => { if (!closed) { broadcast('voyage-changed'); quiz.moved() } } })
  // Reads those that are new here or changed, one at a time and never in the way of the one on screen. The ones
  // the conversation names go first, open or not. One that couldn't be read waits for the next recheck.
  let looking = false, mate; const missions = require('./mission-names.cjs').open({ mark, recheck })
  async function readOthers() {
    if (!quiz?.joined() || looking || closed) return
    looking = true
    const due = () => {
      if (closed || view?.state !== 'ready' || view.lost) return
      const named = quiz.named(), first = v => named.has(v.slug) ? 0 : v.waiting ? 1 : 2
      const wanted = rows.filter(v => v.slug !== view.voyage.slug && (v.status === 'open' || named.has(v.slug)))
      for (const slug of others.keys()) if (slug !== view.voyage.slug && !wanted.some(v => v.slug === slug)) others.delete(slug)
      return wanted.filter(v => { const kept = others.get(v.slug); return kept?.mark !== mark(v) || (kept.failed && Date.now() - kept.at >= recheck) }).sort((a, b) => first(a) - first(b))[0] ?? missions.due(rows, view.voyage.slug)
    }
    const read = []; let named = false
    try {
      for (let v; (v = due());) {
        const kept = { mark: mark(v), at: Date.now(), all: others.get(v.slug)?.all }
        try { const { all, partial } = await entries(cfg, v.slug); kept.all = partial ? undefined : all; missions.read(v, all) } catch { kept.failed = true; missions.read(v) }
        if (v.status !== 'open' && !quiz.named().has(v.slug)) { named = true; continue }
        others.set(v.slug, kept); read.push(v.slug)
      }
    } finally { looking = false }
    if ((named || read.length) && !closed) { broadcast('voyage-changed'); if (read.length) { quiz.follow(read); quiz.moved(read) } }
  }
  // A listed Voyage as Home and the sidebar show it. A quiz there counts once, however many questions it has.
  // One is running as soon as any of its steps is, whether or not the Engine has given that step to anyone.
  const going = v => v.started || !(v.slug === view.voyage.slug ? view.steps : inForce(others.get(v.slug)?.all ?? [])?.body.steps ?? []).some(begun) ? v : { ...v, started: true }
  const quizzed = v => {
    const q = quiz.brief(v.slug)
    if (quiz.changing(v.slug)) v = { ...v, changing: true }
    if (!q) return v
    const { waiting, has, none, ...shown } = q, { oldest, ...row } = v
    return { ...row, waiting: Math.max(0, (v.waiting ?? 0) - waiting) + (none ? 0 : 1), ...(oldest && !has(oldest.question) ? { oldest } : {}), ...(none ? {} : { quiz: shown }) }
  }

  // Main-only selection lifetime. This pins what was observed, never grants
  // an Engine capability or substitutes for the host's workspace lease.
  let pinned, preview, choosing, conversation
  // A main-selected, point-in-time excerpt belongs only to the requesting
  // window. Never cache it on the shared journal view or the list of Voyages.
  function forgetConversation() {
    if (!conversation) return
    const old = conversation
    conversation = undefined
    old.signal.removeEventListener('abort',old.clear)
    old.controller.abort()
    if (!closed && old.snapshot) broadcast('voyage-changed')
  }
  function selected(item) {
    return conversation === item && !item.signal.aborted && !closed &&
      view?.voyage?.slug === item.voyage && item.key === workKey()
  }
  // Main calls this on a thread hint. A burst during a read needs one
  // trailing read. The hint itself never supplies a message or a receipt.
  async function updateConversation(item) {
    if (item.pending) {
      item.again = true
      return item.pending
    }
    item.pending = (async()=>{
      try {
        do {
          item.again = false
          if (!(await refresh(true)) || !selected(item)) return false
          const result = await source.read(item.controller.signal)
          if (!selected(item) || !(await refresh(true)) || !selected(item)) return false
          const next = require('./crew-request.cjs').forDisplay(result,source.ship,item.voyage,item.result)
          item.result = result
          if (!isDeepStrictEqual(item.snapshot,next)) {
            item.snapshot = next
            broadcast('voyage-changed')
          }
        } while (item.again && selected(item))
        return selected(item)
      } finally {
        item.pending = undefined
      }
    })()
    try {
      const ok = await item.pending
      if (!ok) item.clear()
      return ok
    } catch (error) {
      item.clear()
      throw error
    }
  }
  // A private, point-in-time comparison for the originating window. Never
  // put selected source into the Engine projection, broadcasts or files.
  function clearPreview() {
    if (!preview) return
    preview.signal?.removeEventListener('abort',clearPreview)
    preview = undefined
    if (!closed) broadcast('voyage-changed')
  }
  function revalidate() {
    if (conversation && !selected(conversation)) forgetConversation()
    if (choosing?.rows && !isDeepStrictEqual(choosing.rows,reviewSteps())) choosing.controller.abort()
    if (pinned && (!pinned.current() || (pinned.workspace && !pinned.workspace()))) release()
    if (preview && !preview.matches()) clearPreview()
  }
  function release() {
    const old = pinned
    pinned = undefined
    old?.controller.abort()
  }
  function assignmentKey(step,entry,role) {
    return reviewKey({closed,view,wanted,cfg,enrollment,consistent},step,entry,role)
  }
  // Only trusted main receives these options. A title can be duplicated or
  // changed, so it is never the destination of a review.
  function reviewSteps() {
    if (closed || pinned || view?.state!=='ready' || view.voyage.slug!==cfg.voyage) return []
    const role='engineer'
    return view.steps.flatMap((s,i)=>{
      const entry=s.assignment?.entry
      const key=s.assignment?.holder.role===role && assignmentKey(s.id,entry,role)
      return key ? [{key,number:i+1,title:s.title,choice:{step:s.id,entry,role}}] : []
    })
  }
  function soleEngineer(rows) {
    return rows.length===1 && view.steps.filter(s=>s.status==='running' &&
      (s.role==='engineer' || s.assignment?.holder.role==='engineer')).length===1
  }
  function pinAssignment(step, entry, role, valid = () => true, retaining) {
    const key = assignmentKey(step,entry,role)
    need(key && !pinned && !choosing && valid())
    const controller = new AbortController()
    const archive = () => checkArchives.get(view.steps.find(s=>s.id===step)?.assignment)
    const receipts = archive()
    const matches = () => valid() && assignmentKey(step,entry,role) === key && isDeepStrictEqual(receipts,archive())
    const current = () => !controller.signal.aborted && matches()
    pinned = {controller,current}
    if (!retaining || retaining !== preview) clearPreview()
    function present(sender,change,signal,repeat,behavior,record) {
      if (!sender || !current() || signal?.aborted) return
      const files = Array.isArray(change) ? Object.freeze(change.map(({relative,oldText,newText,check,copy})=>
        Object.freeze({relative,oldText,newText,check,copy}))) : undefined
      const {relative,oldText,newText,copy} = files ? files[0] : change
      const check = files ? ['failed','unavailable','not-run','passed'].find(state=>files.some(f=>f.check===state)) : change.check
      if (files) need(files.length>=2 && files.every(f=>f.copy===copy && (copy==='saved' || f.check==='not-run')))
      need(copy === 'saved' || (copy === 'proposed' && check === 'not-run'))
      const reopenSample=cfg.pilot && copy==='saved' && options.reopenSample?.(files ?? change)
      const saved=record?.(files?files.map(f=>f.check):[check],behavior)
      const data = Object.freeze({voyage:view.voyage.slug,revision:view.revision,step,entry,
        relative,oldText,newText,copy,check,...(reopenSample ? {reopenSample} : {}),...(files ? {files,behavior,experiments:behavior!==undefined && check!=='not-run'?[behavior]:[]} : {}),
        ...(repeat && copy === 'saved' ? {ticket:require('node:crypto').randomUUID(),
          runs:Object.freeze(saved?.runs ?? (check === 'not-run' ? [] : [check])),
          ...(saved?{recordedRuns:saved.recorded,changed:saved.changed,experiments:saved.experiments,fileRuns:saved.fileRuns}: {})} : {})})
      clearPreview()
      preview = {sender,data,signal,matches,repeat,role,valid,key,head:saved?.head}
      signal?.addEventListener('abort',clearPreview,{once:true})
      broadcast('voyage-changed')
    }
    function watchWorkspace(check) {
      need(current() && pinned?.controller === controller && !pinned.workspace && typeof check === 'function')
      pinned.workspace = check
    }
    function workspace() {
      need(current() && enrollment && cfg.repo && (cfg.state || cfg.pilot?.state))
      const a = view.steps.find(row=>row.id === step).assignment
      const recorded = consistent.get(a)
      need(recorded && recorded.step === step && recorded.holder.role === role)
      const {worktree,baseline,branch} = recorded
      return {config:{...enrollment,home:cfg.home,repo:cfg.repo,state:cfg.state ?? cfg.pilot.state},worktree,baseline,branch}
    }
    return Object.freeze({key, receipts, voyage:view.voyage.slug, step, entry, role, current, present, workspace, watchWorkspace,
      async confirm() { need(current() && await refresh(true) && current()) },
      signal:controller.signal, release() { if (pinned?.controller === controller) release() }})
  }

  // Re-read the recorded files only. The renderer never supplies a path,
  // a digest to trust, a command, or a revision to run.
  let lastFiles
  function fileOffer(v, row) {
    const a = row.assignment, h = a?.handback
    if (!cfg.repo || !h || !consistentReports.has(a) || a.changed || a.unknown || v.lost || v.partial || v.omitted ||
        (wanted && v.voyage.slug !== wanted) || a.step !== row.id ||
        v.steps.filter(other => other.id === row.id).length !== 1) return
    const files = h.refs.filter(r => r.kind === 'file')
    if (files.length < 2 || !files.some(r => r.label && r.sha256)) return
    // The result describes one exact set of citations. Re-read the supporting
    // logs too, and retire the receipt if a check or its evidence changes.
    const evidence = files.concat(a.checks.flatMap(c=>c.refs.filter(r=>r.kind==='file')))
    const ticket = 'files-' + digest(JSON.stringify([v.voyage.slug,v.revision,a.entry,h.entry,h.commits,
      a.checks.map(c=>[c.entry,c.candidate,c.exit]),evidence.map(r => [r.id,r.sha256])]))
    return { ticket, ids: [...new Set(evidence.map(r => r.id))], hashes: evidence.map(check.observed) }
  }
  function locateFiles(ticket) {
    if (view?.state !== 'ready') return
    return view.steps.map(row => fileOffer(view,row)).find(x => x?.ticket === ticket)
  }
  // Only a disposable main-process harness can supply a fixed suite runner.
  // Match the exact Engine entries and every recorded input before offering it.
  // The ordinary package never includes or supplies this test driver. The
  // sealed integration test uses its own temporary Ship and synthetic crew.
  const recipe = options.suites
  if (recipe && !cfg.pilot) {
    need(cfg.crew?.ship === 'fixture' && cfg.voyage === 'crew-test' &&
      /^\/private\/tmp\/d21-crew-[\w-]+\/fixture$/.test(cfg.home) &&
      cfg.repo === join(cfg.home,'..','project') && cfg.crew.state === cfg.state)
    require('./crew-state.cjs').verify({...cfg.crew,home:cfg.home,repo:cfg.repo})
  }
  const history = recipe && recipe.history(cfg,recipe)
  // History and execution must resolve the same unique assignment, in any plan position.
  function replayStep() {
    if (view?.state !== 'ready' || view.voyage.slug !== cfg.voyage) return
    const matches = view.steps.filter(s => s.id === recipe.pin.step || s.assignment?.entry === recipe.pin.assignment)
    if (matches.length === 1 && matches[0].id === recipe.pin.step &&
        matches[0].assignment?.entry === recipe.pin.assignment) return matches[0]
  }
  const recorded = () => replayStep()?.assignment.checks.filter(c =>
    c.command === options.suites.command).reverse() ?? []
  const suites = history && options.suites.controller(options.suites, () => {
    const row = replayStep()
    if (!row || closed || pinned || preview || view.voyage.status !== 'open') return
    const a = row.assignment
    if (!messageSteps.has(view.steps) || !fileOffer(view,row) || a.accepted || a.handback.returned) return
    const refs = item => item.refs.map(r => [r.id, r.sha256])
    const checks = a.checks.filter(c => c.command !== options.suites.command)
    if ([a.handback,...checks].some(item => item.refs.some(r => r.kind !== 'file' || !r.label || r.hash !== 'matches'))) return
    return { voyage: view.voyage.slug, revision: view.revision, step: row.id, assignment: a.entry,
      report: a.handback.entry, commits: a.handback.commits, files: refs(a.handback),
      checks: checks.map(c => [c.entry,c.candidate,c.command,c.exit,refs(c)]) }
  }, () => refresh(true), () => { if (!closed) broadcast('voyage-changed') }, undefined,
  {read: () => history.read(recorded()), save: history.save})
  function eligibility(v) {
    return v?.state === 'ready' ? [messageSteps.has(v.steps),messageSteps.get(v.steps), ...v.steps.map(row => consistentReports.has(row.assignment))] : []
  }
  // Read back after any read under way, never over it, so a switch of Voyage finishes and says so.
  let reading, due = false
  async function readBack() {
    if (due) return
    due = true
    while (reading) await reading.catch(() => {})
    due = false
    if (!closed) await refresh(true)
  }
  function refresh(full) {
    const mine = reading = readJournal(full).finally(() => { if (reading === mine) reading = undefined })
    return mine
  }
  async function readJournal(full = false) {
    clearTimeout(timer)
    const ticket = ++generation, listing = rows
    let next
    try {
      const read = new Date().toISOString()
      const { all, chosen } = await choose(cfg, wanted)
      // While the shown Voyage has nothing new, a poll is the one list read.
      if (!full && chosen && last?.state === 'ready' && Date.now() - whole < recheck &&
          chosen.slug === last.voyage.slug && chosen.through === last.voyage.through) {
        next = { ...last, read, voyages: listed(all, oldest(chosen.slug)) }
      } else {
        next = { ...(await observe(cfg, check, chosen ?? null, proof)), read, voyages: listed(all, oldest(chosen?.slug)) }
        whole = Date.now()
      }
      if (ticket === generation) rows = all
    } catch (error) {
      // Keep the last view, marked with when it was read. Never blank a known record.
      const reason = error instanceof Unreachable ? 'unreachable' : error instanceof Outdated ? 'outdated' : 'unavailable'
      next = last ? { ...last, lost: reason } : { state: reason }
    }
    if (closed || ticket !== generation) return
    if (!next.lost && ['ready', 'empty'].includes(next.state)) last = next
    const changed = JSON.stringify({ ...view, read: 0 }) !== JSON.stringify({ ...next, read: 0 }) ||
      !isDeepStrictEqual(eligibility(view), eligibility(next))
    // What was read of the Voyage that leaves the screen still stands until its row changes.
    if (view?.state === 'ready' && next.state === 'ready' && view.voyage.slug !== next.voyage.slug && journals.get(view.steps))
      others.set(view.voyage.slug, { mark: mark(view.voyage), at: Date.now(), all: journals.get(view.steps) }), missions.read(view.voyage, journals.get(view.steps))
    const moved = between(view, next, listing, rows); view = next
    const withdrawn = !!lastFiles && !isDeepStrictEqual(locateFiles(lastFiles.ticket)?.hashes,lastFiles.hashes)
    if (withdrawn) lastFiles = undefined
    const replayChanged = suites?.update()
    proof?.project(view)
    revalidate()
    if (changed || replayChanged || withdrawn) broadcast('voyage-changed')
    sitting?.keep()
    // Once the Engine answers, held and unknown answers go again, each looked up first.
    if (sitting && !next.lost && next.state === 'ready') { void sitting.resume(next); quiz.follow(); rulings.follow(); void rulings.sweep(rows)?.then(handover.look); handover.look(!moved || moved.length > 0) }
    if (quiz && changed) quiz.moved(moved)
    timer = setTimeout(refresh, poll)
    if (!next.lost && next.state === 'ready') { void peek(); void readOthers() }
    return true
  }

  // After a poll that reached the Engine, at most one brief of another Voyage, and only when
  // its list row changed since it was last read. The one read longest ago goes first, so a
  // busy Voyage can't keep the rest waiting. It has no timer, never holds up the Voyage
  // shown, and a failure leaves that Voyage's count standing until the next recheck.
  async function peek() {
    if (peeking) return
    const waiting = rows.filter(v => v.waiting > 0)
    for (const slug of asks.keys()) if (!waiting.some(v => v.slug === slug)) asks.delete(slug)
    const due = v => {
      const kept = asks.get(v.slug)
      return kept?.mark !== mark(v) || (kept.failed && Date.now() - kept.at >= recheck)
    }
    const at = v => asks.get(v.slug)?.at ?? 0
    const [v] = waiting.filter(v => v.slug !== view.voyage.slug && due(v)).sort((a, b) => at(a) - at(b))
    if (!v) return
    peeking = true
    const kept = { mark: mark(v), at: Date.now(), ask: null }
    try { kept.ask = oldestAsk(v, await send(cfg, 'voyage.brief', { voyage: v.slug })) } catch { kept.failed = true }
    peeking = false
    if (closed) return
    asks.set(v.slug, kept)
    // A view marked lost stays as it was last seen. The next poll that gets through redraws it.
    if (view.lost || view.state !== 'ready') return
    const voyages = listed(rows, oldest(view.voyage.slug))
    if (JSON.stringify(voyages) === JSON.stringify(view.voyages)) return
    last = view = { ...view, voyages }
    broadcast('voyage-changed')
  }

  // A ticket names one saved comparison in one window. It is not approval.
  // Results stay local to the comparison and never enter Engine evidence.
  // Read-only status stage. Neither roster nor catalogue crosses IPC.
  if (cfg.statusShip) {
    let reading = false
    handle('journal-roster', async (sender, ...args) => {
      if (args.length || closed || reading || sender.isDestroyed()) return null
      reading = true
      try {
        const ship = cfg.statusShip, start = Date.now()
        const catalogue = await send(cfg, 'catalogue.list', {})
        const crew = await send(cfg, 'crew.roles', {scope:{ship}})
        if (closed || sender.isDestroyed() || !Array.isArray(crew.roles) || crew.roles.some(r => r.ship !== ship)) return null
        const { enrollmentStatus } = require('./crew-enrollment-status.cjs')
        return enrollmentStatus({ship, roles:['first-mate','engineer'], crew, catalogue,
          crewScope:{ship}, catalogueAt:start, crewAt:start, now:Date.now()})
      } catch { return null }
      finally { reading = false }
    })
  }
  handle('journal-visual', (_,ticket) => {
    if (closed || (wanted && wanted!==view?.voyage?.slug)) return null
    if (typeof ticket === 'string' && ticket.startsWith('work-')) return check.work?.picture(ticket) ?? null
    if (typeof ticket === 'string' && ticket.startsWith('result-')) return check.media.load(view,ticket)
    return cfg.visuals ? require('./visual-evidence.cjs').load(cfg,view,ticket) : null
  })
  handle('journal-evidence', (_, ticket) => closed || typeof ticket !== 'string' ? null : check.opener.load(ticket))
  handle('journal-recheck', async (sender,ticket) => {
    revalidate()
    if (choosing || suites?.busy()) return false
    if (suites && typeof ticket === 'string' && ticket.startsWith('suites-')) return suites.run(sender,ticket)
    if (typeof ticket === 'string' && ticket.startsWith('files-')) {
      const selected = locateFiles(ticket)
      if (closed || pinned || !selected) return false
      const run = lastFiles?.ticket === ticket ? lastFiles.run + 1 : 1
      check.forget(selected.ids)
      if (!await refresh(true)) return false
      const result = locateFiles(ticket)
      if (closed || pinned || !result) return false
      lastFiles = { ...result, run }
      broadcast('voyage-changed')
      return true
    }
    if (proof && !pinned && typeof ticket === 'string' && ticket.startsWith('proof-')) {
      if (proof.project(view)?.ticket !== ticket || !await refresh(true) || pinned ||
          !proof.run(view,ticket)) return false
      broadcast('voyage-changed')
      return true
    }
    const item = preview
    if (pinned || !item || !item.repeat || item.sender !== sender || !item.data.ticket ||
        item.data.ticket !== ticket || !item.matches()) return false
    const {step,entry,runs} = item.data
    let pin
    const update = fields => {
      item.data = Object.freeze({...item.data,...fields})
      broadcast('voyage-changed')
    }
    try {
      pin = pinAssignment(step,entry,item.role,item.valid,item)
      item.signal?.addEventListener('abort',pin.release,{once:true,signal:pin.signal})
      need(pin.key === item.key && !item.signal?.aborted)
      const confirm = async () => {
        need(await refresh(true) && preview === item && pin.current())
      }
      update({ticket:undefined,replay:'pending'})
      await confirm()
      let assertSaved,record
      const result = await item.repeat(pin,confirm,(check,save) => { assertSaved = check; record=save })
      // The final process can finish between polls. Hold the lease through
      // the last Engine read, then verify the selected pair without yielding.
      await confirm()
      assertSaved?.()
      const check = typeof result==='string' ? result : result.check
      let files
      if (item.data.files && check!=='not-run') {
        need(result.files.length===item.data.files.length)
        files = Object.freeze(item.data.files.map((f,i)=>{
          need(f.relative===result.files[i].relative)
          return Object.freeze({...f,check:result.files[i].check})
        }))
      }
      need(preview === item && pin.current() && ['passed','failed','unavailable','not-run'].includes(check))
      const skipped = check === 'not-run'
      if (!skipped && record) {
        const saved=record(files?files.map(f=>f.check):[check],result.behavior,item.head)
        item.head=saved.head
        update({ticket:require('node:crypto').randomUUID(),replay:'done',check,
          ...(files?{files,behavior:result.behavior,changed:saved.changed}:{}),
          recordedRuns:saved.recorded,experiments:saved.experiments,fileRuns:saved.fileRuns,runs:Object.freeze(saved.runs)})
        return true
      }
      update({ticket:require('node:crypto').randomUUID(),replay:skipped ? 'skipped' : 'done',
        ...(skipped ? {} : {check,...(files ? {files,behavior:result.behavior,
          experiments:result.behavior!==undefined ? [...item.data.experiments,result.behavior] : item.data.experiments,
          changed:files.some((f,i)=>f.check!==item.data.files[i].check)} : {}),runs:Object.freeze([...runs,check])})})
      return true
    } catch {
      if (preview === item) update({ticket:undefined,replay:'expired'})
      return false
    } finally { pin?.release() }
  })
  const projected = () => sitting && view?.state === 'ready' ? { ...view, voyages: missions.on(rulings.listed(view.voyages), view.voyage.slug, journals.get(view.steps))?.map(r => handover.redone(r, view.voyage.slug)).map(going).map(v => v.started === false && handover.begun(v.slug) ? { ...v, started: true } : v).map(quizzed), ...rulings.beside(sitting.view(view)), steps: handover.steps(view.voyage.slug, view.steps), dropped: handover.dropped(view.voyage.slug), quiz: quiz.view(view.voyage.slug) } : view
  let handed // the Voyage the page was last given
  handle('operator-read', sender => {
    handed = view?.voyage?.slug; revalidate()
    if (!view) return view
    let journal = projected()
    if (journal.state === 'ready') {
      const key=workKey()
      journal = { ...journal, workKey:key, steps: journal.steps.map(row => {
        const projected=key && journal.steps.length>1 ? {...row,messageKey:stepKey(key,row.id)} : row
        const offer = fileOffer(journal,row)
        if (!offer) return projected
        const files = { ...(suites ? { suites: suites.project(row) } : {}), ticket: offer.ticket, run: lastFiles?.ticket === offer.ticket ? lastFiles.run : undefined }
        return { ...projected, assignment: { ...row.assignment, files } }
      }) }
    }
    if (conversation?.snapshot && sender === conversation.sender && selected(conversation))
      journal = {...journal,crewReview:{...structuredClone(conversation.snapshot),selection:conversation.selection}}
    const observation = proof?.project(view)
    if (observation) journal = {...journal,observation}
    if (preview && sender === preview.sender && preview.matches())
      journal = {...journal,localChange:preview.data}
    return {journal:require('./past-voyages.cjs').display(journal)}
  })
  // The same read as each look, now. A link may name what another program has only just recorded.
  handle('operator-refresh', async () => {
    while (reading) await reading.catch(() => {})
    return !closed && await refresh(true) === true
  })
  // Show another listed Voyage, in place. To stay keeps the one the page was last given, and takes no name from it.
  const show = async slug => {
    suites?.invalidate(); choosing?.controller.abort()
    wanted = slug; revalidate(); await refresh(true)
    return view?.state === 'ready' && view.voyage.slug === slug
  }
  handle('journal-choose', async (_, slug) => { need(typeof slug === 'string' && view?.voyages?.some(v => v.slug === slug)); return show(slug) })
  handle('journal-stay', async () => !!view?.voyages?.some(v => v.slug === handed) && show(handed))
  // The one First mate has just recorded for the owner takes the place of the page it was started on, so no
  // press names it. No other Voyage opens this way.
  handle('journal-follow-new', async (_, slug) => { need(typeof slug === 'string' && quiz?.made(slug) && view?.voyages?.some(v => v.slug === slug)); return show(slug) })
  // Every Voyage's records, for Search. It takes nothing from the page, and asks only
  // what observe() asks.
  const search = require('./ship-search.cjs').open({ mark, offline: error => error instanceof Unreachable || error instanceof Outdated,
    list: async () => (await choose(cfg)).all,
    read: async voyage => {
      const [brief, { pages }] = await Promise.all([send(cfg, 'voyage.brief', { voyage }), entries(cfg, voyage)])
      return { brief, pages }
    } })
  handle('journal-records', async () => {
    need(!closed)
    try { return { state: 'ready', read: new Date().toISOString(), voyages: await search() } }
    catch (error) { return { state: error instanceof Unreachable ? 'unreachable' : error instanceof Outdated ? 'outdated' : 'unavailable' } }
  })
  // The Voyages whose plan names this Page. Only their records say so, so it is never kept twice.
  handle('journal-plan-of', async (_, page) => {
    need(!closed && text(page, 128))
    try { return (await search()).filter(v => v.page === page).map(v => v.slug) } catch { return [] }
  })
  // Every listed Voyage that names this Page, open or ended, for Below Deck, and those that couldn't be read whole.
  handle('journal-naming', async (_, page) => {
    need(!closed && text(page, 128))
    try {
      const all = await search()
      return { voyages: all.flatMap(({ slug, title, names }) => names && [...names.plan, ...names.start].includes(page) ? [{ slug, title, plan: names.plan.includes(page) }] : []),
        unread: all.filter(v => v.state !== 'whole').map(v => v.title) }
    } catch { return null }
  })
  // Unsent words, with the other drafts of this Ship. The slot's own folder is made new with each build.
  if (sitting) {
    const drafts = require('./voyage-drafts.cjs').open(cfg.crew?.hostDir ?? cfg.state)
    handle('voyage-drafts-read', () => drafts.read())
    handle('voyage-drafts-keep', (_, kept) => drafts.keep(kept))
  }
  // An answer is something said to First mate, so it ends an earlier Stop. Otherwise, what the owner is told of one that nothing was written down of.
  const answered = act => {
    try { act(); mate?.spoke?.(); return true } catch (error) {
      if (error instanceof Sitting.TooLong) return 'too-long'
      if (error instanceof Sitting.Unsaved) return 'not-saved'
      if (error instanceof Sitting.Moved) return error.message || 'changed'
      throw error
    }
  }
  if (sitting) handle('sitting-act', (sender, request) => {
    need(view?.state === 'ready')
    return answered(() => sitting.act(request, view))
  })
  const closes = sitting && voyageClose.open({ read: voyage => entries(cfg, voyage), book: sitting, prove: sitting.prove, record: voyageClose.recorder(cfg), shut: sitting.lets.shut })
  if (quiz) handle('quiz-act', async (sender, request) => {
    // The conversation shows quizzes and plans of other Voyages than the one on screen. The press names which.
    need(view?.state === 'ready' && request && typeof request.voyage === 'string')
    if (closes.takes(request.action)) { need(request.voyage === view.voyage.slug); const out = await closes.act(request); await readBack(); return out }
    // Accepted work still goes in, is left out or is said to be there once its Voyage is closed.
    need(['bring', 'leave', 'there'].includes(request.action) || quiz.answers(request.voyage))
    if (handover.takes(request.action)) return handover.act(request.action, request.question)
    if (request.action === 'ask') return quiz.startQuiz(request.voyage, sender)
    if (request.action === 'plan') return quiz.startPlan(request.voyage, sender)
    if (request.action === 'tell') return quiz.send(request.voyage, sender)
    if (request.action === 'ruling') return rulings.send(request.question, sender)
    if (request.action === 'ruling-back') return rulings.leave(request.question)
    if (request.action === 'records-seen') return rulings.seenGone()
    return answered(() => quiz.act(request, request.voyage))
  })
  await refresh()
  return {
    // Main only. No renderer handler chooses a reader, role, thread or message.
    // The caller owns the sender lifetime and checks both role pins at fetch.
    async showConversation(sender,selection) {
      need(source && Object.keys(selection).every(k=>k==='key' || k==='signal'))
      const {key,signal} = selection
      const {voyage} = source
      need(sender && typeof key === 'string' && key && signal instanceof AbortSignal && !signal.aborted &&
        voyage === view?.voyage?.slug && key === workKey())
      forgetConversation()
      // Opaque presentation identity. No role, thread or message ID crosses IPC.
      const item = {sender,key,voyage,signal,selection:randomUUID(),controller:new AbortController(),clear:()=>{if (conversation===item) forgetConversation()}}
      conversation = item
      signal.addEventListener('abort',item.clear,{once:true})
      return updateConversation(item)
    },
    async refreshConversation(sender) {
      if (!conversation || conversation.sender !== sender || !selected(conversation)) return false
      return updateConversation(conversation)
    },
    cancelReplay(sender) {
      suites?.invalidate()
      if (cfg.pilot && preview?.sender === sender && preview.data.replay === 'pending') {
        release()
        clearPreview()
      }
    },
    async pilotChoice(select) {
      need(cfg.pilot && !closed && !pinned && !choosing)
      const controller=new AbortController()
      const previous=reviewSteps()
      const single=soleEngineer(previous)
      choosing={controller}
      try {
        const refreshed=await refresh(true)
        if (controller.signal.aborted) return null
        need(refreshed)
        const rows=reviewSteps()
        // A visible step can lose eligibility during the read. Never silently
        // redirect the review to whichever other assignment survived.
        if (single && soleEngineer(rows) && isDeepStrictEqual(previous,rows)) return rows[0].choice
        need(rows.length && typeof select==='function')
        choosing.rows=rows
        const index=await select(rows.map(({number,title})=>({number,title})),controller.signal)
        if (index===null || controller.signal.aborted) return null
        need(Number.isSafeInteger(index) && index>=0 && index<rows.length)
        need(await refresh(true))
        if (controller.signal.aborted || !isDeepStrictEqual(rows,reviewSteps())) return null
        return rows[index].choice
      } finally { choosing=undefined }
    },
    async pinMessage(key) {
      const current = () => typeof key === 'string' && matchesWork(key)
      if (current() && await refresh(true) && current()) return current
    },
    reviewVoyage() {
      if (!closed && view?.state === 'ready' && !view.lost && view.voyage.status === 'open' &&
          (!wanted || wanted === view.voyage.slug)) return view.voyage.slug
    },
    pinAssignment,
    attention: () => withQuestions(projected(), slug => { const row = rows.find(x => x.slug === slug), kept = others.get(slug); return row && kept?.all && !kept.failed && kept.mark === mark(row) ? kept.all : undefined }, slug => quiz?.brief(slug)),
    dismiss() { forgetConversation(); choosing?.controller.abort(); suites?.invalidate(); release(); clearPreview() },
    refresh: () => refresh(true),
    sitting,
    // First mate's conversation joins it with connect(). See quiz.cjs.
    quiz: quiz && { ...quiz, connect(conversation) { mate = conversation; quiz.connect(conversation); void readOthers() } },
    rulings, handover,
    // Where the crew works, so the files kept with a result (work.cjs) can be read.
    joinWork(projects, direct) { check.work = require('./work.cjs').reader(projects, direct); void refresh(true) },
    // Pending journal work finished, the journal still open: a quit can be cancelled. Not `rested`, it isn't waited for again: a press is on disk with its key, and `leave` holds those behind it.
    idle: () => sitting?.idle(), merging: () => !!handover?.merging(), // no update while accepted work is being put into the project
    async close(rested = true) { closed = true; if (!rested) sitting?.leave(); forgetConversation(); choosing?.controller.abort(); suites?.invalidate(); release(); clearPreview(); clearTimeout(timer); await Promise.all([Promise.race([sitting?.idle(), require('node:timers/promises').setTimeout(rested ? 10_000 : 0, undefined, { ref: false })]).then(() => sitting?.leave()), handover?.close()]) },
  }
}

// For Below Deck: a Voyage's entries and the Engine's status, as the Engine gave them.
function reader(binding) {
  const ask = async read => {
    try { return { state: 'ok', ...await read() } } catch (error) {
      return { state: error instanceof Unreachable ? 'unreachable' : error instanceof Outdated ? 'outdated' : 'unavailable' }
    }
  }
  return {
    entries: voyage => ask(async () => { const { all, partial } = await entries(binding, voyage); return { entries: all, partial } }),
    status: () => ask(async () => ({ status: await send(binding, 'fleet.status', {}) })),
  }
}

module.exports = { reader, trialRecipe, assignmentTrial, open, observe, validate, checker, daily }
