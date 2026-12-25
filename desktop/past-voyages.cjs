'use strict'
// Past Voyages: a read-only projection of what the Engine already answered.
// The caller passes the results of voyage.list 1, voyage.brief 1 and
// voyage.entries 2. Nothing here reads a file, calls the Engine or acts.
//
// Everything returned is what someone recorded, at the time they recorded it. A
// check that passed, a file, a commit or a pull request is never looked at again
// here, so none of it says how things stand now. Every string is plain text:
// show it as text, never as markup, and never make a link out of one.
//
// A result that is malformed or belongs to another Voyage is refused whole, with
// an error that carries none of it.
const { split, readAnswer, optionsOf } = require('./decision-text.cjs'), promises = require('./plan-lines.cjs')
const PAGE = 500, MAX_ENTRIES = 5000, MAX_VOYAGES = 1024
const SLUG = /^[a-z0-9-]{1,64}$/, SCOPE = /^(?:ship|mission:([a-z0-9-]{1,64}))$/, ID = /^ve_[0-9A-Za-z_-]{1,64}$/
// The Mission's own name, which an entry carries among its refs (mission-names.cjs).
const NAMES = /^marlotte:mission-name\//
const STATUSES = ['open', 'held', 'done', 'archived'], LEVELS = ['external', 'recorded', 'supervised']
const STEPS = ['waiting', 'queued', 'running', 'done', 'failed', 'held']
const REFS = ['commit', 'branch', 'file', 'pr', 'url', 'request', 'receipt']

const need = condition => { if (!condition) throw Error('Past Voyage record unavailable') }
const whole = n => Number.isSafeInteger(n) && n >= 0
const object = v => { need(v && typeof v === 'object' && !Array.isArray(v)); return v }

// --- Text -------------------------------------------------------------------
const HIDDEN = '[hidden]'
// Formatting, direction and control characters, which can make text read as
// something it is not. Tab and newline are kept.
const UNSEEN = /[\p{Cf}\p{Zl}\p{Zp}\p{Cs}\p{Co}]|(?![\t\n])\p{Cc}/gu
// A value as it is typed: quoted (also inside other quoting), or up to a space.
// A quote that never closes hides the rest, so no word of a secret is left over.
const VALUE = String.raw`(?:"(?:[^"\\]|\\[\s\S])*(?:"|\\?$)|'(?:[^'\\]|\\[\s\S])*(?:'|\\?$)|“[^”]*(?:”|$)|\\"[\s\S]*?(?:\\"|$)|\\'[\s\S]*?(?:\\'|$)|(?:\\[\s\S]|[^\s&\\]|\\$)+)`
// The third part, where there is one, is a quick look that saves the slow search.
const SECRETS = [
  [/-----BEGIN[^-]{0,40}PRIVATE KEY-----[\s\S]*?(?:-----END[^-]{0,40}-----|$)/g, HIDDEN],
  [/\b(?:sk|pk|rk)[-_][\w-]{8,}|\bgh[opusr]_\w{8,}|\bgithub_pat_\w{8,}|\bglpat-[\w-]{8,}|\bxox[a-z]-[\w-]{8,}|\b(?:AKIA|ASIA)[0-9A-Z]{12,}|\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, HIDDEN],
  // A header can hold several parts, so the rest of its line goes.
  [/\b(authorization["']?\s{0,4}[:=])[^\n]+/gi, `$1 ${HIDDEN}`],
  [RegExp(String.raw`\b(bearer)\s+(?:tokens?["']?\s{0,4}[:=]?\s{0,4})?${VALUE}`, 'gi'), `$1 ${HIDDEN}`],
  [/\b(basic)\s+[\w.~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  // Short ones are told from "basic plan" by a capital, a digit or padding.
  [/\b([Bb]asic|BASIC)\s+(?=[a-z+/_-]*[A-Z0-9=])[\w+/=-]{4,}/g, `$1 ${HIDDEN}`],
  [RegExp(String.raw`\b([\w-]{0,40}(?:api[_-]?key|access[_-]?key|token|secret|passw(?:or)?d|passphrase|credential|cookie)[\w-]{0,40}["']?\s{0,4}[:=]\s{0,4})${VALUE}`, 'gi'), `$1${HIDDEN}`, /[:=]/],
  [RegExp(String.raw`((?<=^|[\s"'])--?[\w-]{0,40}(?:key|token|secret|passw(?:or)?d|passphrase|credential)[\w-]{0,40}\s+)${VALUE}`, 'gi'), `$1${HIDDEN}`],
  [/\/\/[^/\s@]{1,512}@/g, `//${HIDDEN}@`],
  [/[\w.+-]{1,64}@[\w-]{1,64}\.[\w.-]{1,64}/g, HIDDEN, /@/],
]
// A home folder names a person. What is under it stays.
const HOME = /(?<!https?:\/\/\S{0,200})\/(?:Users|home)\/[^/\s"'`:]+|\b[A-Za-z]:\\Users\\[^\\\s"'`]+/g
const redact = s => SECRETS.reduce((t, [find, put, hint]) => !hint || hint.test(t) ? t.replace(find, put) : t, s).replace(HOME, '~')

function clean(value, max = 16384) {
  need(typeof value === 'string' && Buffer.byteLength(value) <= max)
  const s = value.replace(/\r\n/g, '\n')
  // Looked for with the unseen characters out, so one inside a key hides nothing.
  const bare = s.replace(UNSEEN, ''), safe = redact(bare)
  return safe === bare ? s.replace(UNSEEN, '\uFFFD') : safe
}
const line = (value, max) => clean(value, max).replace(/\s+/g, ' ').trim()
const maybe = (name, value, make = clean) => value === undefined ? {} : { [name]: make(value) }
function texts(value, make = clean) {
  need(value === undefined || (Array.isArray(value) && value.length <= 1024))
  return (value ?? []).map(v => make(v))
}
const one = (value, allowed) => { need(allowed.includes(value)); return value }
const time = value => { need(typeof value === 'string' && value.length <= 64 && /^\d{4}-\d\d-\d\d[Tt ]/.test(value) && !Number.isNaN(Date.parse(value))); return value }
const id = value => { need(typeof value === 'string' && ID.test(value)); return value }

// --- Voyages ----------------------------------------------------------------
function summary(v) {
  object(v)
  need(typeof v.voyage === 'string' && SLUG.test(v.voyage) && typeof v.scope === 'string' && SCOPE.test(v.scope) &&
    whole(v.entries) && whole(v.through) &&
    (v.started === undefined || typeof v.started === 'boolean') && (v.waiting === undefined || whole(v.waiting)))
  const mission = SCOPE.exec(v.scope)[1]
  return { voyage: v.voyage, scope: v.scope, ...(mission ? { mission } : {}), title: line(v.title), ...maybe('goal', v.goal),
    status: one(v.status, STATUSES), level: one(v.level, LEVELS), entries: v.entries, through: v.through,
    recorded: time(v.last_recorded_at),
    // Absent means the Engine did not say. It is never false or 0.
    ...(v.started === undefined ? {} : { started: v.started }), ...(v.waiting === undefined ? {} : { waiting: v.waiting }) }
}

const fold = s => s.normalize('NFKC').toLowerCase()

// The searchable list. `voyages` holds only Voyages recorded as done. Archived
// ones are apart, because the list does not say whether they were done first.
// Held and open ones are counted, never listed as past.
function index(result, { query = '' } = {}) {
  need(Array.isArray(object(result).voyages) && result.voyages.length <= MAX_VOYAGES && typeof query === 'string' && query.length <= 1024)
  const all = result.voyages.map(summary)
  need(new Set(all.map(v => v.voyage)).size === all.length)
  const words = fold(query).split(/\s+/).filter(Boolean)
  const found = v => {
    const text = fold([v.title, v.goal ?? '', v.voyage, v.mission ?? ''].join('\n'))
    return words.every(w => text.includes(w))
  }
  const of = status => all.filter(v => v.status === status)
  return { voyages: of('done').filter(found), archived: of('archived').filter(found),
    totals: Object.fromEntries(STATUSES.map(s => [s, of(s).length])) }
}

// --- Entries ----------------------------------------------------------------
const BODY = {
  voyage: b => ({ title: line(b.title), ...maybe('goal', b.goal), status: one(b.status, STATUSES) }),
  plan: b => {
    need(whole(b.revision) && Array.isArray(b.steps) && b.steps.length <= 1024)
    return { revision: b.revision, steps: b.steps.map(s => ({ id: line(object(s).id), title: line(s.title), ...maybe('outcome', s.outcome),
      ...maybe('role', s.role, line), needs: texts(s.needs, line), status: one(s.status, STEPS) })) }
  },
  // The worktree is a path on someone's Mac, so it is left out.
  assignment: b => ({ step: line(b.step), holder: { role: line(object(b.holder).role), ...maybe('alias', b.holder.alias, line),
    ...maybe('provider', b.holder.provider, line), ...maybe('harness', b.holder.harness, line) },
    ...maybe('branch', b.branch, line), ...maybe('baseline', b.baseline, line) }),
  decision: b => ({ question: clean(b.question), options: texts(b.options), ...maybe('recommendation', b.recommendation),
    status: one(b.status, ['requested', 'resolved']), ...maybe('resolution', b.resolution), ...maybe('source', b.source),
    ...maybe('waiting_on', b.waiting_on, line) }),
  handback: b => ({ assignment: id(b.assignment), outcome: clean(b.outcome), commits: texts(b.commits, line), claims: texts(b.claims) }),
  verification: b => {
    need(Number.isSafeInteger(b.exit_code) && typeof b.independent === 'boolean')
    // Who ran it, and that they were independent, is what the recorder said.
    return { assignment: id(b.assignment), candidate: line(b.candidate), command: clean(b.command), exit_code: b.exit_code,
      run_by: line(b.run_by), claimed_independent: b.independent }
  },
  acceptance: b => ({ ...maybe('assignment', b.assignment, id), accepted_by: line(b.accepted_by), judgment: clean(b.judgment), residual: texts(b.residual) }),
  return: b => ({ assignment: id(b.assignment), handback: id(b.handback), reason: clean(b.reason) }),
  handoff: b => ({ from: line(b.from), in_flight: texts(b.in_flight), next: clean(b.next), questions: texts(b.questions) }),
}

// `exact` is false when anything was hidden or replaced, so a shortened
// reference is never taken for the one recorded.
function reference(r) {
  need(typeof object(r).id === 'string' && (r.sha256 === undefined || (typeof r.sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.sha256))))
  // A web address keeps no query: that is where signed and secret links put it.
  const bare = r.id.replace(/^(https?:\/\/[^?#]*)\?[^#]*/i, '$1')
  const shown = line(bare, 8192)
  return { kind: one(r.kind, REFS), id: shown, exact: shown === r.id, ...(r.sha256 ? { sha256: r.sha256 } : {}) }
}

function entry(x, slug) {
  object(x)
  need(x.voyage === slug && whole(x.seq) && typeof x.kind === 'string' && (x.refs === undefined || (Array.isArray(x.refs) && x.refs.length <= 64)))
  need(typeof x.caller === 'string' && x.caller.includes(':'))
  // A kind this does not know is kept in order, by name, with nothing read from it.
  const known = Object.hasOwn(BODY, x.kind)
  return { entry: id(x.id), seq: x.seq, kind: line(x.kind, 64), ...(known ? { body: BODY[x.kind](object(x.body)) } : { unknown: true }),
    level: one(x.level, LEVELS), trust: one(x.trust, ['asserted', 'authenticated']),
    by: line(x.caller.slice(x.caller.indexOf(':') + 1), 1024), occurred: time(x.occurred_at), recorded: time(x.recorded_at),
    ...(x.supersedes === undefined ? {} : { replaces: id(x.supersedes) }), replaced_by: [], refs: (x.refs ?? []).filter(r => !NAMES.test(object(r).id)).map(reference) }
}

function stitch(pages, slug) {
  need(Array.isArray(pages) && pages.length > 0 && pages.length <= MAX_ENTRIES)
  const all = []
  let more
  pages.forEach((page, i) => {
    // Only a page that says there is more may have one after it.
    need(i === 0 || more !== undefined)
    need(Array.isArray(object(page).entries) && page.entries.length <= PAGE && all.length + page.entries.length <= MAX_ENTRIES)
    for (const raw of page.entries) {
      const e = entry(raw, slug)
      // seq counts across the whole Engine, so gaps are ordinary.
      need(all.length === 0 || e.seq > all.at(-1).seq)
      all.push(e)
    }
    more = page.next_after
    need(more === undefined || (page.entries.length > 0 && more === all.at(-1).seq))
  })
  need(new Set(all.map(e => e.entry)).size === all.length)
  return { all, more: more !== undefined }
}

// --- One Voyage -------------------------------------------------------------
// `summary` is the row the reader chose, as voyage.list answered it; optional.
// `pages` are the voyage.entries results in the order they were read.
function detail(slug, { summary: listed, brief, pages }) {
  need(typeof slug === 'string' && SLUG.test(slug))
  const now = summary(object(brief).voyage), row = listed === undefined ? undefined : summary(listed)
  need(now.voyage === slug && (!row || (row.voyage === slug && row.scope === now.scope)))
  const { all, more } = stitch(pages, slug)
  const reasons = [], flagged = new Set(), byId = new Map(all.map(e => [e.entry, e]))
  const flag = (kind, code, entry) => {
    const mark = `${code} ${entry ?? ''}`
    if (flagged.has(mark)) return
    flagged.add(mark)
    reasons.push({ kind, code, ...(entry ? { entry } : {}) })
  }

  // The three reads happen one after another, so they can disagree.
  const last = all.at(-1)?.seq ?? -1
  if (row && ['status', 'through', 'entries', 'recorded', 'waiting'].some(k => row[k] !== now[k])) flag('stale', 'changed-since-list')
  if (last > now.through || all.length > now.entries || (more && last >= now.through)) flag('stale', 'changed-since-brief')
  if (more) flag('partial', 'more-pages')
  if (last < now.through || all.length < now.entries) flag('partial', 'missing-entries')

  // An id the record names but these pages do not hold is said to be missing.
  const link = (target, kind) => {
    const e = byId.get(target)
    if (!e) flag('partial', 'missing-record', target)
    else if (e.kind !== kind) flag('conflict', 'wrong-kind', target)
    return e?.kind === kind ? { entry: target, seq: e.seq } : { entry: target, missing: true }
  }
  for (const e of all) {
    if (e.replaces) {
      const old = byId.get(e.replaces)
      link(e.replaces, e.kind)
      if (old?.kind === e.kind) {
        if (old.seq >= e.seq) flag('conflict', 'replaced-by-earlier', e.entry)
        old.replaced_by.push(e.entry)
        if (old.replaced_by.length > 1) flag('conflict', 'replaced-twice', old.entry)
      }
    }
    if (e.body?.assignment) link(e.body.assignment, 'assignment')
    if (e.kind === 'return') {
      link(e.body.handback, 'handback')
      const back = byId.get(e.body.handback)
      if (back?.kind === 'handback' && back.body.assignment !== e.body.assignment) flag('conflict', 'other-assignment', e.entry)
    }
  }

  const at = e => ({ entry: e.entry, seq: e.seq })
  const kinds = Map.groupBy(all, e => e.kind), of = kind => kinds.get(kind) ?? []
  const live = kind => of(kind).filter(e => e.replaced_by.length === 0)

  // The brief says which plan is current. The entries have to agree.
  const plans = live('plan'), top = plans.reduce((a, b) => !a || b.body.revision >= a.body.revision ? b : a, undefined)
  if (brief.plan !== undefined) need(whole(object(brief.plan).revision))
  const planned = brief.plan && id(brief.plan.entry)
  if (planned) {
    link(planned, 'plan')
    const p = byId.get(planned)
    if (p?.kind === 'plan' && p.body.revision !== brief.plan.revision) flag('conflict', 'plan-differs', planned)
  }
  // A current plan these pages lack is already said to be missing.
  if (top && top.entry !== planned && (!planned || byId.has(planned))) flag('stale', 'plan-changed', top.entry)
  const said = of('voyage'), latest = said.at(-1)
  if (latest && last >= now.through && latest.body.status !== now.status) flag('stale', 'status-changed', latest.entry)
  const partial = reasons.some(r => r.kind === 'partial'), stale = reasons.some(r => r.kind === 'stale')

  // A record these pages lack can replace one they hold: withdraw an acceptance,
  // answer a decision. So what stands now is said only of a complete record, and
  // is null otherwise. What the entries held here would say is in `last_known`.
  const complete = reasons.length === 0, sure = value => complete ? value : null

  const revisions = of('plan').map(e => ({ ...at(e), revision: e.body.revision, current: sure(e.entry === planned), replaced_by: e.replaced_by }))
  // Plans with the same number that nothing replaced, once for each number.
  const competing = [...Map.groupBy(plans, p => p.body.revision)].filter(([, same]) => same.length > 1)
    .map(([revision, same]) => ({ revision, entries: same.map(p => p.entry) }))

  const about = Object.fromEntries(['handback', 'return', 'verification', 'acceptance'].map(k => [k, Map.groupBy(of(k), e => e.body.assignment)]))
  const named = (kind, a) => (about[kind].get(a.entry) ?? []).map(at)
  // One reported again since isn't accepted, as acceptance.cjs says of any record that is no press here.
  const newest = (kind, a) => live(kind).findLast(e => e.body.assignment === a.entry)?.seq
  const accepted = a => newest('acceptance', a) !== undefined && !(newest('handback', a) > newest('acceptance', a))
  const sent = new Set(live('return').map(e => e.body.handback))
  const assignments = of('assignment').map(a => ({ ...at(a), replaced_by: a.replaced_by, accepted: sure(accepted(a)),
    handbacks: (about.handback.get(a.entry) ?? []).map(h => ({ ...at(h), replaced_by: h.replaced_by, returned: sure(sent.has(h.entry)) })),
    returns: named('return', a), checks: named('verification', a), acceptances: named('acceptance', a) }))

  // What the record leaves open. The journal has no way to close a residual, so
  // one stands until the acceptance that names it is replaced.
  const current = byId.get(planned), handoff = live('handoff').at(-1)
  const unresolved = [
    ...live('acceptance').flatMap(e => e.body.residual.map(text => ({ what: 'residual', text, ...at(e) }))),
    ...live('decision').filter(e => e.body.status === 'requested').map(e => ({ what: 'decision', text: split(e.body.question)[0], ...at(e) })),
    ...live('assignment').filter(a => !accepted(a)).map(e => ({ what: 'assignment', text: e.body.step, ...at(e) })),
    ...(current?.kind === 'plan' ? current.body.steps.filter(s => s.status !== 'done')
      .map(s => ({ what: 'step', text: s.title, status: s.status, ...at(current) })) : []),
    ...(handoff?.body.questions ?? []).map(text => ({ what: 'question', text, ...at(handoff) })),
  ]
  // Only a judgment on the whole Voyage is its outcome. None means none was recorded.
  const outcome = live('acceptance').filter(e => e.body.assignment === undefined)
    .map(e => ({ judgment: e.body.judgment, accepted_by: e.body.accepted_by, ...at(e) }))

  const evidence = all.flatMap(e => [
    ...e.refs.map(r => ({ ...r, ...at(e) })),
    ...(e.kind === 'handback' ? e.body.commits.map(c => ({ kind: 'commit', id: c, exact: /^[\w./-]+$/.test(c), ...at(e) })) : []),
  ])

  // The status run it is in now, and whether an archived Voyage was done first.
  const from = said.findLastIndex(e => e.body.status !== now.status) + 1
  const since = complete && said[from]
  const before = complete ? said.findLast(e => e.body.status !== 'archived')?.body.status === 'done' : null
  const settled = complete && latest

  return {
    voyage: slug, scope: now.scope, ...(now.mission ? { mission: now.mission } : {}),
    // The brief cuts long text; the entry it came from has it whole.
    title: settled ? latest.body.title : now.title,
    ...(settled ? (latest.body.goal === undefined ? {} : { goal: latest.body.goal }) : now.goal === undefined ? {} : { goal: now.goal }),
    status: now.status,
    // Null when there are entries later than the status the brief gave.
    completed: flagged.has('status-changed ' + latest?.entry) || now.status !== 'done' ? false : flagged.has('changed-since-brief ') ? null : true,
    ...(now.status === 'archived' ? { done_before_archive: before } : {}),
    since: since ? { ...at(since), occurred: since.occurred, recorded: since.recorded } : null,
    level: now.level, through: now.through, recorded: now.recorded,
    record: { complete, partial, stale, conflict: reasons.some(r => r.kind === 'conflict'),
      held: all.length, expected: now.entries, reasons },
    outcome: sure(outcome), unresolved: sure(unresolved), competing: sure(competing),
    ...(complete ? {} : { last_known: { outcome, unresolved, competing } }),
    revisions, decisions: of('decision').map(e => ({ ...at(e), status: e.body.status, replaced_by: e.replaced_by })),
    assignments, acceptances: of('acceptance').filter(e => e.body.assignment === undefined).map(e => ({ ...at(e), replaced_by: e.replaced_by })),
    evidence, prs: evidence.filter(r => r.kind === 'pr'),
    // The whole record in the order the Engine recorded it. The lists above name
    // entries in here by id.
    entries: all,
  }
}

const TYPES = { voyage: 'voyage', plan: 'plan', assignment: 'assignment', decision: 'decision', handback: 'result',
  return: 'result', verification: 'evidence', acceptance: 'acceptance', handoff: 'handoff' }
const SAID = { open: 'opened', held: 'put on hold', done: 'completed', archived: 'archived' }

// One readable row for each entry of a detail, and the judgments that still
// stand, with all the text the checks above let through. The Voyage's history shows
// these, and Search shortens them. `facts` are details only the history has room for.
function history(detail) {
  const judgments = [], steps = new Map(), assigned = new Map(), seqs = new Map()
  // Later plans rename steps, so the last title recorded wins.
  for (const e of detail.entries) {
    seqs.set(e.entry, e.seq)
    if (e.kind === 'plan') for (const s of e.body.steps) steps.set(s.id, s.title)
    if (e.kind === 'assignment') assigned.set(e.entry, e.body)
  }
  const decisions = new Map(detail.entries.filter(e => e.kind === 'decision').map(e => [e.entry, e]))
  const rows = detail.entries.map(entry => {
    const { seq, kind, body: b, refs, replaced_by, recorded } = entry
    const task = kind === 'assignment' ? b : assigned.get(b?.assignment), step = task && steps.get(task.step)
    const on = said => step ? said + ' · ' + step : said
    let title = 'Journal entry', lines = [], facts = []
    switch (kind) {
      case 'voyage': title = 'Voyage ' + SAID[b.status]; lines = [b.title, b.goal]; break
      case 'plan': title = 'Plan, revision ' + b.revision; lines = [...b.steps.map(s => s.outcome ? s.title + ': ' + s.outcome : s.title), ...promises.said(promises.all({ refs }))]; break
      case 'assignment': title = step ?? 'Work assigned'; lines = ['Assigned to ' + b.holder.role.replace(/-/g, ' ')]
        if (!step) facts = ['Step ' + b.step]
        break
      case 'decision': {
        // Each part on its own line, so a choice is never run into what is said about it.
        const [question, why] = split(b.question), asked = optionsOf(entry, e => decisions.get(e.replaces)), { choice, words } = readAnswer(asked, b.resolution), [best, reason] = split(b.recommendation), options = b.options.map(split)
        title = question
        lines = [why, b.resolution ? (choice ? 'Chose: ' + choice : (asked ? 'Own words: ' : 'Answer: ') + words) : b.status === 'requested' ? 'No answer in this record' : '', choice && words && 'Note: ' + words,
          best && 'Recommended: ' + best, reason, options.length && 'Options: ' + options.map(([o]) => o).join(' · '), ...options.map(([o, about]) => about && o + ': ' + about)]; break
      }
      case 'verification': title = on(b.exit_code === 0 ? 'Check passed' : 'Check failed'); lines = [b.command]
        facts = ['Exit code ' + b.exit_code, 'Candidate ' + b.candidate]; break
      case 'handback': title = on('Work returned'); lines = [b.outcome, ...b.claims]; break
      case 'handoff': title = 'Handoff'; lines = [...b.in_flight, b.next, ...b.questions]; break
      case 'return': title = on('Changes requested'); lines = [b.reason]; break
      case 'acceptance':
        title = b.assignment ? on('Work accepted') : 'Voyage accepted'
        lines = [b.judgment, ...b.residual.map(x => 'Left open: ' + x)]
        if (!replaced_by.length) judgments.push({ title, text: b.judgment, remaining: b.residual })
        break
    }
    const evidence = refs.filter(r => !promises.read(r)).map(r => {
      if (r.kind === 'file') return r.id.split('/').at(-1)
      if (r.kind === 'commit' && /^[0-9a-f]{40}$/.test(r.id)) return 'Commit ' + r.id.slice(0, 8)
      if (r.kind === 'pr' && /^#\d+$/.test(r.id)) return 'PR ' + r.id
      const pr = r.kind === 'pr' && r.exact && /^https:\/\/github[.]com\/([a-z0-9_.-]+\/[a-z0-9_.-]+)\/pull\/([0-9]+)$/i.exec(r.id)
      return pr ? pr[1] + ' PR #' + pr[2] : r.kind + ' reference'
    })
    // Only a later record can stand for this one, so two that name each other both stay.
    const by = Math.max(...replaced_by.map(x => seqs.get(x)))
    return { seq, type: TYPES[kind] ?? 'other', title, recorded, replaced: !!replaced_by.length, ...(by > seq ? { by } : {}),
      lines: lines.filter(Boolean), facts, evidence }
  })
  return { rows, judgments }
}

// The ordinary overview and rail accompany the past record over IPC. Apply
// the same display rules without altering the main process's journal or pins.
function historicalDisplay(value) {
  if (typeof value === 'string') return clean(value.replace(/(https?:\/\/[^?#\s]*)\?[^\s]*/gi, '$1'))
  if (Array.isArray(value)) return value.map(historicalDisplay)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k,v]) => {
      // Journal routing keys are already validated by main. A reference id,
      // unlike a step id, can contain a private path or signed URL.
      const route = typeof v === 'string' && (
        (k === 'slug' && SLUG.test(v)) || (k === 'scope' && SCOPE.test(v)) ||
        (k === 'entry' && ID.test(v)) ||
        ((k === 'step' || (k === 'id' && !value.kind && value.status)) && SLUG.test(v)))
      return [k, route ? v : historicalDisplay(v)]
    }))
  }
  return value
}
function display(journal) {
  const historical = row => row?.status === 'done' || row?.status === 'archived'
  const {voyages, ...rest} = journal
  return { ...(historical(rest.voyage) ? historicalDisplay(rest) : rest),
    ...(voyages ? { voyages: voyages.map(row => historical(row) ? historicalDisplay(row) : row) } : {}) }
}
module.exports = { index, detail, history, line, PAGE, MAX_ENTRIES, display }
