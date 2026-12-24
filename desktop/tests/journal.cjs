'use strict'
// node --test desktop/tests/journal.cjs. A fake CLI answers with the Engine's
// voyage.* shapes (engine/r1-voyage-journal, crates/marlotte-engine-api/src/voyage.rs).
// The view must stay read only, keep the last record when the Engine goes
// away, and never read a claim stronger than the record proves.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const journal = require('../journal.cjs')

const sha = data => createHash('sha256').update(data).digest('hex')
// What a line reads as: every tag but rows and paragraphs dropped, and text only a screen reader hears left out.
const text = html => html.replace(/<span class="visually-hidden">[^<]*<\/span>/g, '').replace(/<(?!\/?(?:article|p)\b)[^>]+>/g, '')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'journal-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const out = join(base, 'out')
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck',
  '--outDir', out, 'workspace/components/journal.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { journalHTML, journalStatus, journalRow, when, clock, stepHTML, reviewHTML, railWork, sittingHTML, homeHTML, handbackStep } = require(join(out, 'components/journal.js'))
// A step's evidence, its handback and Accept are in the step, opened from its plan row.
// The overview and every step, as the owner reads them across the views.
const whole = v => journalHTML(v) + v.steps.map(s => stepHTML(v, s.id)).join('')

// A repository with one file as recorded, one changed and one gone.
const repo = join(base, 'repo')
fs.mkdirSync(repo)
fs.writeFileSync(join(repo, 'same.rs'), 'same')
fs.writeFileSync(join(repo, 'edited.rs'), 'after')
fs.writeFileSync(join(base, 'outside.log'), 'outside')
const home = join(base, 'engine')
fs.mkdirSync(home, { mode: 0o700 })

const cli = join(base, 'marlotte')
fs.writeFileSync(cli, `#!${process.execPath}
const fs = require('node:fs'), { join } = require('node:path')
const home = process.env.MARLOTTE_FLEET_HOME
fs.appendFileSync(join(home, 'calls.log'), JSON.stringify({ argv: process.argv.slice(2), env: Object.keys(process.env).sort() }) + '\\n')
const mode = fs.existsSync(join(home, 'mode')) ? fs.readFileSync(join(home, 'mode'), 'utf8') : ''
if (mode === 'down') { console.log('{"ok":false,"error":{"code":"unreachable"}}'); process.exit(2) }
// An Engine from before voyage.entries version 2, which has only version 1.
if (mode === 'old' && process.argv[6] === 'voyage.entries' && process.argv.includes('2')) {
  console.log('{"ok":false,"error":{"code":"unknown_op","message":"voyage.entries v2 is not an operation this Engine runs; it runs v1."}}'); process.exit(1)
}
const argv = process.argv.slice(2), flag = f => argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined
const op = argv[4], input = JSON.parse(flag('--input'))
// Left unpinned, a call gets the newest version. In 'other' the Engine answers a version it wasn't asked.
const v = Number(flag('--op-version') ?? 2) + (mode === 'other' ? 1 : 0)
const data = JSON.parse(fs.readFileSync(join(home, 'fixture.json'), 'utf8'))
let result
if (op === 'catalogue.list') result = { operations:[{name:'crew.roles',v:1,permission:null,mutating:false}] }
else if (op === 'crew.roles') result = { roles: data.roster }
else if (op === 'voyage.list') result = { voyages: data.voyages }
else if (op === 'voyage.brief') {
  // One Voyage's brief can fail while the rest of the Engine answers.
  const fail = data.fail?.[input.voyage]
  if (fail === 'unreachable') { console.log('{"ok":false,"error":{"code":"unreachable"}}'); process.exit(2) }
  if (fail === 'outdated') { console.log('{"ok":false,"error":{"code":"unknown_op"}}'); process.exit(1) }
  if (fail === 'garbled') { console.log('{"ok":'); process.exit(0) }
  result = data.briefs?.[input.voyage] ?? data.brief
}
else if (op === 'voyage.entries') {
  const rest = data.entries.filter(x => input.after === undefined || x.seq > input.after)
  const page = rest.slice(0, Math.min(input.limit, data.page ?? 500))
  result = { entries: page, ...(rest.length > page.length ? { next_after: page.at(-1).seq } : {}) }
} else process.exit(1)
const caller = mode === 'imposter' ? { kind: 'agent', id: 'observer', via: 'socket' } : { kind: 'app', id: 'observer', via: 'socket', uid: 501 }
console.log(JSON.stringify({ ok: true, result, receipt: { id: 'r', op: mode === 'swapped' ? 'voyage.record' : op, v, caller, at: 'now', outcome: 'ok' } }))
`, { mode: 0o700 })

let seq = 0
const at = '2026-12-16T21:30:00Z'
// Half an hour after the record, so its times read as the same day's, whenever the test runs.
clock.now = () => new Date(Date.parse(at) + 30 * 60e3)
function e(kind, body, extra = {}) {
  seq += 1
  return { id: 've_' + seq, seq, voyage: 'build-marlotte', kind, body, level: 'recorded', trust: 'asserted',
    caller: 'agent:first-mate', occurred_at: at, recorded_at: at, key: 'k' + seq, ...extra }
}
const voyage = e('voyage', { title: 'Build Marlotte', goal: 'Dogfood the Voyage journal', status: 'open', scope: 'ship' })
const steps = [
  { id: 'r1', title: 'Record the journal in the Engine', status: 'done' },
  { id: 'd1', title: 'Show the journal in the desktop', status: 'running' },
  { id: 'nightly', title: 'Publish a Nightly', status: 'waiting' },
]
const plan = e('plan', { revision: 2, steps })
const r1 = e('assignment', { step: 'r1', holder: { role: 'engine-implementer', provider: 'claude' }, branch: 'engine/r1-voyage-journal' })
const r1back = e('handback', { assignment: r1.id, outcome: 'Journal recorded through marlotte call.', commits: ['b1407f4c0ffee'], claims: ['Four ops'] },
  { caller: 'agent:engine-implementer', refs: [
    { kind: 'file', id: join(repo, 'same.rs'), sha256: sha('same') },
    { kind: 'file', id: join(repo, 'edited.rs'), sha256: sha('before') },
    { kind: 'file', id: join(repo, 'gone.rs'), sha256: sha('gone') },
    { kind: 'file', id: join(base, 'outside.log'), sha256: sha('outside') },
    { kind: 'branch', id: 'engine/r1-voyage-journal' }] })
const r1check = e('verification', { assignment: r1.id, candidate: 'b1407f4c0ffee', command: 'cargo test -p marlotte-engine',
  exit_code: 0, run_by: 'architecture-reviewer', independent: true })
const r1accept = e('acceptance', { assignment: r1.id, accepted_by: 'first-mate', judgment: 'Meets the contract.' })
const d1 = e('assignment', { step: 'd1', holder: { role: 'desktop-implementer', provider: 'codex' } }, { level: 'supervised' })
const d1back = e('handback', { assignment: d1.id, outcome: 'View drafted.', commits: ['abc1234'], claims: [] }, { level: 'external', caller: 'agent:desktop-implementer' })
// The writer flags its own check independent; the view must not believe it.
const d1check = e('verification', { assignment: d1.id, candidate: 'abc1234', command: 'node --test', exit_code: 0, run_by: 'desktop-implementer', independent: true })
const asked = e('decision', { question: 'Publish a Nightly tonight?', options: ['Yes', 'Wait for review'], recommendation: 'Wait for review', status: 'requested', waiting_on: 'owner' })
const other = e('decision', { question: 'Which shape for brief paging?', status: 'requested', waiting_on: 'architecture-principal' })
const handoff = e('handoff', { from: 'first-mate', next: 'Review D1 screenshots', in_flight: ['D1 review'], questions: [] })
const entries = [voyage, plan, r1, r1back, r1check, r1accept, d1, d1back, d1check, asked, other, handoff]
const summary = { voyage: 'build-marlotte', scope: 'ship', title: 'Build Marlotte', goal: 'Dogfood the Voyage journal',
  status: 'open', level: 'recorded', entries: entries.length, through: seq, last_recorded_at: at }
const brief = {
  voyage: summary, plan: { entry: plan.id, revision: 2, steps },
  assignments: [{ entry: d1.id, step: 'd1', holder: d1.body.holder, level: 'supervised', last_kind: 'verification', last_recorded_at: at }],
  decisions: [{ entry: other.id, question: other.body.question, waiting_on: 'architecture-principal' },
    { entry: asked.id, question: 'Publish a Nightly…', recommendation: 'Wait for review', waiting_on: 'owner' }],
  handbacks: [{ entry: d1back.id, assignment: d1.id, outcome: 'View drafted.' }],
  handoff: { entry: handoff.id, caller: 'agent:first-mate', recorded_at: at, ...handoff.body },
  omitted: { steps: 0, assignments: 0, decisions: 0, handbacks: 0 },
}
const fixture = (data = {}) => fs.writeFileSync(join(home, 'fixture.json'),
  JSON.stringify({ voyages: [summary], brief, entries, page: 4, ...data }))
const mode = m => fs.writeFileSync(join(home, 'mode'), m)
const calls = () => fs.readFileSync(join(home, 'calls.log'), 'utf8').trim().split('\n').map(JSON.parse)
const binding = (extra = {}) => ({ cli, cliHash: sha(fs.readFileSync(cli)), home, repo, ...extra })

async function opened(extra,conversationSource,externalDialogue) {
  const handlers = {}
  const changes = []
  const port = await journal.open({ buildPlan: { journal: binding(extra) } },
    (name, fn) => { handlers[name] = fn }, name => changes.push(name), { poll: 3600e3, conversationSource, externalDialogue })
  after(() => port.close())
  return { port, read: () => handlers['operator-read'](), changes, handlers }
}

test('this Mac’s own Engine home is refused, also through a link', () => {
  const mac = join(base, 'mac')
  const own = join(mac, 'Library', 'Application Support', 'Marlotte', 'Fleet')
  fs.mkdirSync(own, { recursive: true })
  fs.symlinkSync(own, join(base, 'link'))
  assert.equal(journal.daily(own, mac), true)
  assert.equal(journal.daily(join(base, 'link'), mac), true)
  assert.equal(journal.daily(home, mac), false)
  assert.throws(() => journal.validate({ ...binding(), home: 'relative' }))
  assert.throws(() => journal.validate({ ...binding(), voyage: '../x' }))
})

test('Search reads every Voyage through the journal, and an absent Engine is said', async () => {
  fixture(); mode('')
  const { handlers } = await opened()
  const read = handlers['journal-records']
  const [first, second] = await Promise.all([read(), read()])
  assert.deepEqual([first.state, second.state], ['ready', 'ready'])
  assert.deepEqual(first.voyages.map(v => [v.slug, v.state, v.records.length]), [['build-marlotte', 'whole', entries.length]])
  fixture({ voyages: [{ ...summary, through: summary.through + 1 }], fail: { 'build-marlotte': 'garbled' } })
  assert.deepEqual((await read()).voyages.map(v => [v.state, v.records.length]), [['unreadable', 0]])
  fixture({ voyages: [{ ...summary, through: summary.through + 2 }], fail: { 'build-marlotte': 'unreachable' } })
  assert.equal((await read()).state, 'unreachable')
  fixture({ voyages: [{ ...summary, through: summary.through + 3 }], fail: { 'build-marlotte': 'outdated' } })
  assert.equal((await read()).state, 'outdated')
  fixture()
})

test('the journal reads as the Engine recorded it, no stronger', async () => {
  fixture(); mode('')
  const { read } = await opened()
  const { journal: v } = read()
  assert.equal(v.state, 'ready')
  assert.equal(v.steps.length, 3)
  const [r, d, n] = v.steps
  assert.equal(r.assignment.entry, r1.id, 'An accepted assignment leaves the brief but keeps its record')
  assert.deepEqual(r.assignment.handback.refs.map(x => x.hash ?? 'none'), ['matches', 'changed', 'missing', 'unchecked', 'none'])
  assert.equal(d.assignment.level, 'supervised')
  assert.equal(n.assignment, undefined)

  assert.equal(r.assignment.checks[0].by, 'first-mate', 'A check keeps who recorded it')
  assert.equal(r.assignment.checks[0].ranBy, 'architecture-reviewer')
  assert.equal(r.assignment.accepted.acceptedBy, 'first-mate')

  const html = journalHTML(v)
  assert.match(html, /<h1 id="journal-title" tabindex="-1">Build Marlotte<\/h1>/)
  assert.doesNotMatch(html,/Needs you|aria-keyshortcuts="Meta\+Shift\+D"/)
  assert.match(html,/<span>Pending work<\/span>.*Publish a Nightly tonight\?<\/p><p class="journey-note">Decision requested/s)
  const actionable=journalHTML({...v,sitting:{}})
  // The brief shortens text; the entry it names is shown whole. Needs you lists it as a row
  // that opens the Sitting, after the handback waiting beside it, which is older.
  assert.match(actionable, /Needs you<\/span><span data-count>2<\/span><kbd data-keycap aria-hidden="true">⌘⇧D<\/kbd><\/h2>\s*<ul data-needs><li data-need="[^"]+">.*?Review step.*?<li data-need="ve_\d+">.*?<p id="need-ve_\d+">Publish a Nightly tonight\?<\/p>.*?data-open-sitting="ve_\d+"/s)
  const multi = structuredClone({...v,sitting:{}})
  multi.steps[1].title='Rules & <limits>'
  multi.steps[1].assignment.handback.outcome='Updated <script> & rules'
  const overview=journalHTML(multi)
  assert.match(overview,/Review step 2, Rules &amp; &lt;limits&gt;.*Outside Marlotte · “Updated &lt;script&gt; &amp; rules”/s)
  assert.doesNotMatch(overview,/<script>|&amp;amp;|<limits>/)
  assert.doesNotMatch(homeHTML(multi),/<limits>/)
  multi.steps[1].assignment.handback={...multi.steps[1].assignment.handback, level:'recorded',by:'first-mate',outcome:'a'.repeat(161)}
  assert.match(journalHTML(multi),/Reported by First mate · “a{160}…”/)
  assert.match(stepHTML(multi,'d1'),/a{161}/)
  for(const [state,label] of [['failed','Failed'],['held','On hold']]){
    multi.steps[1].status=state
    assert.match(stepHTML(multi,'d1'),new RegExp(label+'.*In review','s'))
    assert.ok(journalHTML(multi).includes(label+' · Needs you'))
  }
  const sitting = sittingHTML(v)
  assert.match(sitting, /<h2 id="q-ve_\d+" tabindex="-1">Publish a Nightly tonight\?<\/h2>.*<li>Yes<\/li><li>Wait for review <span data-recommended>Recommended<\/span><\/li>/s)
  assert.match(html, /Other open decisions<\/h2>.*Which shape.*Waiting on Architecture Principal/s)
  // Handbacks came from the implementers and one from outside, so no one reporter is named for the page.
  assert.match(text(html), /journey-note">Read only</)
  assert.doesNotMatch(text(html), /journey-note">[^<]*Last recorded/)
  assert.doesNotMatch(text(html), /journey-note">[^<]*Reported by/)
  assert.match(html, /data-step="r1".*data-source>Assignment reported by First mate</s)
  assert.match(text(sitting), /Publish a Nightly tonight\?.*data-source>Reported by First mate · Asked \d/s)
  // The recorder is named when it is not the verifier.
  assert.match(text(html), /data-step="r1".*Engine implementer · Claude<\/p>/s)
  // The plan names who checked and who accepted. The step's page has the commit and who reported it.
  assert.match(text(html), /data-verification>Checked by Architecture reviewer · Accepted by First mate</)
  assert.match(whole(v), /<code data-short title="b1407f4c0ffee">b1407f4c0ffee<\/code>/)
  assert.match(html, /data-step="r1"(?:(?!<article).)*<span class="phase"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>Done<\/span>/s)
  const r1html = stepHTML(v, 'r1'), d1html = stepHTML(v, 'd1')
  assert.match(r1html, /<code title="[^"]*\/repo\/same.rs">same.rs<\/code><\/button>&nbsp;· <span data-hash="matches">Matches the record.*Changed since recorded.*Missing.*outside.log<\/code>&nbsp;· <span data-hash="unchecked">Not checked/s)
  // What this Mac has opens. What it can't open is only words.
  const opens = [...r1html.matchAll(/data-open-evidence="([^"]*)"/g)].map(m => m[1].split('/').at(-1))
  assert.deepEqual([...new Set(opens)].sort(), ['edited.rs', 'same.rs'])
  const revised = { ...v, sitting: {}, steps: [{ ...r, assignment: { ...r.assignment, accepted: undefined,
    handback: { ...r.assignment.handback, commits: ['revision-b'] },
    checks: [{ ...r.assignment.checks[0], candidate: 'revision-b', independent: false, exit: 1 }, ...r.assignment.checks] } }] }
  for (const page of [reviewHTML(revised), stepHTML(revised, 'r1')]) {
    assert.doesNotMatch(page, /Verified by/)
    assert.match(page, /Awaiting verification.*Awaiting acceptance.*1 check failed.*Other or unconfirmed revision/s)
  }
  assert.match(reviewHTML(revised), /data-review-action data-open-step="r1">Review step 1/)
  assert.doesNotMatch(reviewHTML({ ...revised, sitting: undefined }), /data-review-action/)
  assert.match(stepHTML(revised, 'r1'), /To send it back, say what should change/)
  const delayed = { ...v, steps: [{ ...r, assignment: { ...r.assignment, accepted: undefined,
    handback: { ...r.assignment.handback, seq: 7, commits: [], outcome: 'Updated report' },
    checks: [{ ...r.assignment.checks[0], seq: 8 }] } }] }
  for (const page of [reviewHTML(delayed), stepHTML(delayed, 'r1')]) {
    assert.doesNotMatch(page, /Verified by|1 check passed/)
    assert.match(page, /Awaiting verification.*Updated report.*Other or unconfirmed revision.*b1407f4c0ffee/s)
  }
  const mixedChecks = stepHTML({ ...v, steps: [{ ...r, assignment: { ...r.assignment,
    checks: [...r.assignment.checks, { ...r.assignment.checks[0], exit: 1 }] } }] }, 'r1')
  assert.match(mixedChecks, /1 of 2 checks failed.*<summary>Inspect evidence<\/summary>.*Crew notes.*Four ops/s)
  assert.match(text(r1html), /Evidence changed.*Evidence missing.*Evidence not checked/s)
  assert.match(d1html, /data-proof-summary>.*1 check passed.*<details data-checks[^>]*><summary>Inspect evidence/s)
  assert.match(r1html, /<li>Commit <code data-short title="b1407f4c0ffee">b1407f4c0ffee<\/code><\/li>/)
  assert.equal(r1html.match(/Branch <code>engine\/r1-voyage-journal<\/code>/g).length, 1, 'The branch is listed once, in the disclosure')
  assert.doesNotMatch(html, /data-evidence/, 'The overview lists the plan; the evidence is in each step')
  assert.doesNotMatch(html, /data-assignment>[^<]*<code>|as reported/)
  // A check flagged independent by its own holder is not verification.
  // Its handback waits on the owner, so its step reads Needs you, in attention.
  assert.match(text(actionable), /data-step="d1".*Desktop implementer · Codex<\/p>.*data-verification>Awaiting verification<(?:(?!<article).)*Needs you/s)
  assert.match(text(d1html), /Desktop implementer \(not(?:&nbsp;|\s)independent\) · Exit 0 · at abc1234 · reported by First mate\s*node --test/)
  // The qualifier wraps as one unit, never as "(not" over "independent)".
  assert.match(d1html, /<span data-check data-meta><span>Desktop implementer \(not&nbsp;independent\) ·<\/span> <span>Exit/)
  assert.match(html, /data-step="nightly"(?:(?!<article).)*data-tone="quiet"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>Not started</s)
  assert.match(html, /<strong>Next:<\/strong> Review D1 screenshots.*From First mate/s)
  // Only these two local discussion controls may accompany navigation and file comparisons. The one that asks First mate says so.
  const localControl = /<button type="button" id="talk-(discuss|more)-((?:decision|handback)-(ve_\d+))" data-talk="\1" data-talk-key="\2"(?: data-ask-mate| aria-haspopup="menu" aria-label="More" title="More") aria-describedby="need-\3">/g
  // The Sitting describes the action by the selected question, not the Overview row.
  const cardControl = new RegExp(localControl.source.replace('need-', 'q-').replace('decision|handback','decision'), 'g')
  assert.equal(sitting.match(cardControl)?.length, 2)
  const clearFilters = '<button type="button" data-plan-clear hidden>Clear filters</button>'
  // A plan read at a glance has nothing to search. A longer one does.
  assert.ok(!html.includes(clearFilters))
  assert.ok(journalHTML({ ...v, steps: Array.from({ length: 7 }, (_, n) => ({ ...v.steps[0], id: 'long-' + n })) }).includes(clearFilters))
  for (const page of [html.replace(clearFilters,''), sitting, r1html, d1html]) assert.doesNotMatch(page.replace(page===sitting ? cardControl : localControl, ''), /Passed|Run in Marlotte|Observed|<button(?! type="button" (?:data-recheck="files-[a-f0-9]{64}"|data-open-evidence="|data-open-(?:step|sitting)=|id="open-[^"]+" data-open-(?:sitting|handback)=|data-choose=|id="sitting-fold"))|<a |No handback recorded|<form/)
  // Every Voyage row carries the same fields; this older list has no waiting count.
  assert.match(journalStatus(v), /^Last recorded /)
  assert.match(journalRow(v), /<strong>Build Marlotte<\/strong><small id="journal-row-status">Last recorded [^<]+<\/small>/)
  assert.doesNotMatch(journalRow(v), /Open|waiting/)

  // Who reported it is on the record itself, never under the goal.
  const crew = { ...v, steps: v.steps.map(s => s.id !== 'd1' ? s : { ...s, assignment: { ...s.assignment, handback: { ...s.assignment.handback, level: 'recorded' } } }) }
  assert.match(text(journalHTML(crew)), /journey-note">Read only</)
  assert.doesNotMatch(journalHTML(crew), /data-source>[^<]*Reported by/)
  const one = { ...v, steps: v.steps.map(s => ({ ...s, assignment: undefined })), handoff: undefined }
  assert.match(text(journalHTML(one)), /journey-note">Read only</)
  // A row that came another way says so on the row.
  const mixed = { ...crew, steps: crew.steps.map(s => s.id === 'nightly' ? { ...s, level: 'external' } : s) }
  assert.match(text(journalHTML(mixed)), /journey-note">Read only</)
  assert.match(journalHTML(mixed), /data-step="nightly".*data-source>Outside Marlotte</s)
  assert.match(journalHTML({ ...one, steps: [{ ...one.steps[2], level: null }] }), /data-source>Source unknown</)
  // Reading stops at the oldest entries, so the newest are what's missing: say so up top.
  const partial = journalHTML({ ...v, partial: true })
  assert.match(text(partial), /journey-note">Read only · Latest entries not read · Last recorded/)
  assert.doesNotMatch(partial, /Some entries aren’t shown/)
  assert.match(journalHTML({ ...v, omitted: 2 }), /Some entries aren’t shown/)
  // A decision without a time says nothing about when.
  assert.doesNotMatch(journalHTML({ ...v, decisions: v.decisions.map(d => ({ ...d, at: undefined })) }), /Asked/)
})

test('done is only done when an independent check passed', async () => {
  fixture(); mode('')
  const v = (await opened()).read().journal
  const strip = (s, change) => s.id === 'r1' ? { ...s, assignment: { ...s.assignment, ...change } } : s
  const reported = journalHTML({ ...v, steps: v.steps.map(s => strip(s, { checks: [] })) })
  assert.match(text(reported), /data-step="r1"(?:(?!<article).)*Awaiting verification · Accepted by First mate/s)
  assert.match(reported, /data-step="r1"(?:(?!<article).)*data-tone="quiet"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>Reported done</s)
  const failed = journalHTML({ ...v, steps: v.steps.map(s => strip(s, { checks: [{ ...s.assignment?.checks[0], exit: 1 }] })) })
  assert.match(text(failed), /Verification failed · Architecture reviewer · reported by First mate/)
  assert.match(failed, /data-step="r1"(?:(?!<article).)*data-tone="quiet"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>Reported done</s)
  // A check run by whoever wrote the handback is not independent either.
  const self = whole({ ...v, steps: v.steps.map(s => strip(s, { checks: [{ ...s.assignment?.checks[0], ranBy: 'engine-implementer' }] })) })
  assert.match(self, /Engine implementer \(not(?:&nbsp;|\s)independent\)/)
  assert.doesNotMatch(self, /Verified by/)
  // Nor is one the holder or the handback's author recorded, whoever it names as runner.
  for (const by of ['engine-implementer', undefined]) {
    const recorded = { ...v, steps: v.steps.map(s => s.id !== 'r1' ? s : { ...s, assignment: { ...s.assignment,
      handback: { ...s.assignment.handback, by: by ? 'someone-else' : 'first-mate' },
      checks: [{ ...s.assignment.checks[0], by: by ?? 'first-mate' }] } }) }
    const html = whole(recorded)
    assert.match(html, /Architecture reviewer \(not(?:&nbsp;|\s)independent\)/)
    assert.doesNotMatch(html, /Verified by/)
    assert.match(html, /data-step="r1"(?:(?!<article).)*data-tone="quiet"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>Reported done</s)
  }
  const states = journalHTML({ ...v, steps: [{ ...v.steps[2], status: 'failed' }, { ...v.steps[2], id: 'h', status: 'held' }] })
  assert.match(states, /data-tone="failure"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>Failed</s)
  assert.match(states, /data-tone="quiet"><svg[^>]*>(?:(?!<\/svg>).)*<\/svg><span>On hold</s)
  // Without a handback the step's evidence is headed as the evidence alone.
  const bare = { ...v, steps: v.steps.map(s => s.id === 'd1' ? { ...s, assignment: { ...s.assignment, handback: undefined } } : s) }
  assert.match(stepHTML(bare, 'd1'), /<section data-evidence="[^"]+" aria-labelledby="[^"]+"><h2 id="[^"]+" tabindex="-1">Evidence<\/h2>/)
  assert.match(text(journalHTML({ ...v, voyage: { ...v.voyage, status: 'held' } })), /journey-note">On hold · Read only/)
})

test('what was decided is shown from the journal, as the record says it was made', async () => {
  const first = e('decision', { question: 'Merge R1?', status: 'resolved', resolution: 'Hold it.', source: 'owner in chat, reported by First mate' }, { level: 'external' })
  const later = e('decision', { question: 'Merge R1?', status: 'resolved', resolution: 'Merge once ci passes.', source: 'owner in chat, reported by First mate' },
    { level: 'external', supersedes: first.id })
  const plain = e('decision', { question: 'Name the home?', status: 'resolved', resolution: 'Dogfood.' })
  fixture({ entries: [...entries, first, later, plain] }); mode('')
  const v = (await opened()).read().journal
  assert.deepEqual(v.decided.map(d => d.resolution), ['Dogfood.', 'Merge once ci passes.'], 'Newest first; a superseded ruling is left out')
  assert.equal(v.decisions.length, 2, 'Open decisions still come from the brief alone')
  const html = journalHTML(v)
  // The record's own account is quoted, and the time says it is when the ruling was recorded.
  assert.match(text(html), /Decided.*Name the home\?\s*<p data-resolution>Dogfood\.<\/p>\s*<p data-source>Reported by First mate · Recorded \d/s)
  assert.match(text(html), /Merge R1\?\s*<p data-resolution>Merge once ci passes\.<\/p>\s*<p data-source>“owner in chat, reported by First mate” · Outside Marlotte · Recorded \d/s)
  // Free text may wrap; the short segments break only between themselves, never before a separator.
  assert.match(html, /<span data-free>“owner in chat, reported by First mate” ·<\/span> <span>Outside Marlotte ·<\/span> <span>Recorded \d/)
  // History comes after the handoff, the three newest shown and the rest behind one disclosure.
  assert.match(html, /data-handoff.*data-decided/s)
  const many = journalHTML({ ...v, decided: [1, 2, 3, 4, 5].map(n => ({ ...v.decided[0], question: 'Q' + n + '?' })) })
  assert.match(text(many), /Q3\?(?:(?!Q4).)*2 earlier decisions.*Q4\?.*Q5\?/s)
  assert.match(journalHTML({ ...v, decided: [1, 2, 3, 4].map(n => ({ ...v.decided[0], question: 'Q' + n + '?' })) }), /1 earlier decision</)
  assert.doesNotMatch(html, /earlier decision/)
  assert.doesNotMatch(html, /Hold it/)
  // Decided is not waiting on anyone.
  assert.equal(html.match(/<section data-waiting[\s\S]*?<\/section>/)[0].match(/data-decision=|data-open-sitting=/g).length, 1)
  assert.doesNotMatch(journalHTML({ ...v, decided: [] }), /Decided<\/h2>/)
  // A ruling the host could not prove whole is refused, not shown in part.
  fixture({ entries: [...entries, e('decision', { question: 'Q?', status: 'resolved' })] })
  assert.notEqual((await opened()).read().journal.state, 'ready')
})

test('a crew alias and a provider read as names, and a reported acceptance says who reported it', async () => {
  fixture(); mode('')
  const v = (await opened()).read().journal
  const r = s => s.id === 'r1' ? { ...s, assignment: { ...s.assignment, holder: { role: 'first-mate', provider: 'anthropic' },
    accepted: { ...s.assignment.accepted, acceptedBy: 'owner', by: 'first-mate-claude' } } } : s
  const html = whole({ ...v, steps: v.steps.map(r) })
  assert.match(text(html), /data-step="r1".*data-assignment>First mate · Claude<\/p>/s)
  // The owner reads as you, as "Needs you" does.
  assert.match(text(html), /data-verification>Awaiting verification · Accepted by you · reported by First mate \(Claude\)</)
  // Who accepted is said in that line; the receipts give the reason, and who reported it.
  assert.match(html, /<h3>Your reason<\/h3>\s*<p class="journey-note">Reported by First mate \(Claude\)/)
  // A holder reads by its alias with the role in the title; an alias that names its provider isn't followed by it.
  const as = (holder) => text(journalHTML({ ...v, steps: v.steps.map(s => s.id === 'r1' ? { ...s, assignment: { ...s.assignment, holder } } : s) }))
  assert.match(as({ role: 'engine', alias: 'r1-implementer', provider: 'anthropic' }), /data-step="r1".*data-assignment>R1 implementer · Claude<\/p>/s)
  assert.match(as({ role: 'first-mate', alias: 'first-mate-claude', provider: 'anthropic' }), /data-step="r1".*data-assignment>First mate \(Claude\)<\/p>/s)
  assert.match(as({ role: 'engine', alias: 'r1-implementer', provider: 'gemini' }), /data-step="r1".*data-assignment>R1 implementer · gemini<\/p>/s)
  assert.match(journalHTML({ ...v, steps: v.steps.map(s => s.id === 'r1' ? { ...s, assignment: { ...s.assignment, holder: { role: 'engine', alias: 'r1-implementer' } } } : s) }),
    /<span title="Engine">R1 implementer<\/span>/)
  // A commit named both in the handback and as a ref is listed once, by its first 7 characters.
  const full = '73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee'
  const twice = whole({ ...v, steps: v.steps.map(s => s.id !== 'r1' ? s : { ...s, assignment: { ...s.assignment,
    handback: { ...s.assignment.handback, commits: [full], refs: [{ kind: 'commit', id: full }] } } }) })
  assert.equal(twice.match(/<li>Commit <code data-short title="73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee">73a1da8b0392a3210b6afe03a5fa6f9db3cb23ee<\/code><\/li>/g).length, 1)
  const css = fs.readFileSync(join(__dirname, '../../workspace/design/theme.css'), 'utf8')
  // One clipped text node: copying a line, or double-clicking the commit, takes the full id once.
  assert.match(css, /\[data-journal\] code\[data-short\] \{ display: inline-block; inline-size: var\(--talk-commit\); overflow: clip; white-space: nowrap; \}/)
  assert.match(css, /--talk-commit: 7ch;/)
  // A meta segment wider than the column wraps inside itself instead of running off it (UX -30).
  assert.match(css, /\[data-meta\]\) > span:not\(\[data-free\]\) \{ display: inline-block; max-width: 100%; vertical-align: top; \}/)
  assert.doesNotMatch(css, /\[data-meta\]\) > span:not\(\[data-free\]\) \{[^}]*nowrap/)
})

test('the warning and failure inks keep their contrast in both themes', () => {
  const css = fs.readFileSync(join(__dirname, '../../workspace/design/theme.css'), 'utf8')
  const blocks = [...css.matchAll(/\{([^}]*--canvas:[^}]*)\}/g)].slice(0, 2).map(m => m[1])
  assert.equal(blocks.length, 2)
  const lum = hex => {
    const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  }
  for (const block of blocks) {
    const token = name => block.match(new RegExp('--' + name + ':\\s*(#[0-9a-f]{6})', 'i'))[1]
    for (const ink of ['attention', 'failure', 'muted', 'primary']) {
      const [a, b] = [lum(token(ink)), lum(token('canvas'))].sort((x, y) => y - x)
      assert((a + 0.05) / (b + 0.05) >= 4.5, ink)
    }
  }
})

test('only the three reads are sent, as the observer, with a bare environment', () => {
  const log = calls()
  assert(log.length >= 4)
  for (const { argv, env } of log) {
    assert.deepEqual(argv.slice(0, 4), ['--json', '--caller', 'app:observer', 'call'])
    assert(['voyage.list', 'voyage.brief', 'voyage.entries'].includes(argv[4]), argv[4])
    // Entries at v2, which include returns; the list and brief at v1.
    assert.deepEqual(argv.slice(5, 8), ['--op-version', argv[4] === 'voyage.entries' ? '2' : '1', '--input'], 'Pinned')
    assert.deepEqual(env.filter(k => !['__CF_USER_TEXT_ENCODING'].includes(k)), ['MARLOTTE_FLEET_HOME', 'PATH'])
  }
  assert(log.filter(c => c.argv[4] === 'voyage.entries').length >= 3, 'Entries are read page by page')
})

test('a lost Engine keeps the last journal with its time, then recovers', async () => {
  fixture(); mode('')
  const { port, read, changes } = await opened()
  mode('down')
  await port.refresh()
  const lost = read().journal
  assert.equal(lost.lost, 'unreachable')
  assert.equal(lost.voyage.title, 'Build Marlotte')
  assert.match(journalHTML(lost), /Connection lost\.<\/strong> Showing the journal as of /)
  assert.match(journalStatus(lost), /^Connection lost · As of /)
  // An unreadable reply is not a lost connection.
  mode('swapped')
  await port.refresh()
  const unread = read().journal
  assert.equal(unread.lost, 'unavailable')
  assert.match(journalHTML(unread), /Couldn’t read the latest journal\.<\/strong> Showing it as of /)
  assert.doesNotMatch(journalHTML(unread), /Connection lost/)
  assert.match(journalStatus(unread), /^Couldn’t read the latest journal · As of /)
  mode('')
  await port.refresh()
  assert.equal(read().journal.lost, undefined)
  assert.deepEqual(changes, ['voyage-changed', 'voyage-changed', 'voyage-changed', 'voyage-changed'])
  await port.refresh()
  assert.equal(changes.length, 4, 'An unchanged journal is not re-announced')
})

test('an unchanged Voyage costs one read a poll, and a new entry brings the whole record', { timeout: 120_000 }, async t => {
  fixture(); mode('')
  const ops = () => fs.readFileSync(join(home, 'calls.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l).argv[4])
  const open = async more => {
    let read
    const port = await journal.open({ buildPlan: { journal: binding() } }, (n, fn) => { if (n === 'operator-read') read = fn }, () => {}, { poll: 10, ...more })
    // Closed even when an assertion fails, or the 10 ms poll keeps the process alive.
    t.after(() => port.close())
    // Each poll that ends stamps the view anew, so polls are counted however long one takes.
    const polls = async (n, until = () => true) => {
      for (let seen = 0, last = read().journal.read; seen < n || !until(read().journal);) {
        await new Promise(r => setTimeout(r, 2))
        if (read().journal.read !== last) { last = read().journal.read; seen++ }
      }
    }
    return { port, polls }
  }
  const { port, polls } = await open({ recheck: 3_600_000 })
  await polls(1)
  const start = ops().length
  await polls(6)
  const quiet = ops().slice(start)
  assert(quiet.every(op => op === 'voyage.list'), quiet.join())
  // One for each, and at most one for a poll that had begun.
  assert(quiet.length >= 5 && quiet.length <= 7, `${quiet.length} reads in 6 polls`)
  // A new entry moves `through`; the next poll reads the whole record, then goes quiet again.
  const moved = { ...summary, through: seq + 1, entries: entries.length + 1 }
  const before = ops().length
  fixture({ voyages: [moved], brief: { ...brief, voyage: moved } })
  await polls(1, v => v.voyage.through === seq + 1)
  const whole = ops().length
  await polls(3)
  assert.equal(ops().slice(before).filter(op => op === 'voyage.brief').length, 1, ops().slice(before).join())
  assert(ops().slice(whole).every(op => op === 'voyage.list'), ops().slice(whole).join())
  await port.close()
  // With no quiet interval every poll reads the whole record, so file evidence stays checked.
  fixture()
  const eager = await open({ recheck: 0 })
  const from = ops().length
  await eager.polls(3)
  await eager.port.close()
  assert(ops().slice(from).filter(op => op === 'voyage.brief').length >= 2)
})

test('voyage.list says whether an open Voyage has started; absent stays absent', async () => {
  const later = { ...summary, voyage: 'later', title: 'Later', started: false }
  const going = { ...summary, voyage: 'going', title: 'Going', started: true }
  fixture({ voyages: [summary, later, going] }); mode('')
  const { port, read } = await opened()
  const listed = read().journal.voyages
  assert.equal('started' in listed.find(v => v.slug === 'build-marlotte'), false)
  assert.equal(listed.find(v => v.slug === 'later').started, false)
  assert.equal(listed.find(v => v.slug === 'going').started, true)
  await port.close()
  // A value that isn't a boolean is not a claim the app will show.
  fixture({ voyages: [{ ...summary, started: 'yes' }] })
  const bad = await opened()
  assert.notEqual(bad.read().journal.state, 'ready')
  await bad.port.close()
})

test('owner decisions stay distinct from unknown, zero and malformed counts', async () => {
  fixture({ voyages: [summary, { ...summary, voyage: 'clear', waiting: 0 }, { ...summary, voyage: 'asked', waiting: 2 }] }); mode('')
  const { port, read } = await opened()
  assert.deepEqual(read().journal.voyages.map(v => v.waiting), [undefined, 0, 2])
  await port.close()
  for (const waiting of [-1, '1', 0.2, 4294967296]) {
    fixture({ voyages: [{ ...summary, waiting }] })
    const bad = await opened()
    assert.notEqual(bad.read().journal.state, 'ready')
    await bad.port.close()
  }
})

// Another Voyage in the list, and the brief the Engine would give for it: newest first.
const row = (slug, waiting, extra = {}) => ({ ...summary, voyage: slug, title: 'Voyage ' + slug, waiting, ...extra })
const ask = (question, recommendation, waiting_on = 'owner') => ({ entry: 've_secret', question, ...(recommendation ? { recommendation } : {}), waiting_on })
const briefOf = (v, decisions, omitted = 0) => ({ voyage: v, assignments: [], decisions, handbacks: [], omitted: { ...brief.omitted, decisions: omitted } })
const until = async (what, ok) => {
  for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise(r => setTimeout(r, 10)) }
  assert.fail('Never came: ' + what)
}
const since = from => calls().slice(from).map(c => c.argv[4] + ' ' + (JSON.parse(c.argv[c.argv.indexOf('--input') + 1]).voyage ?? '')).map(s => s.trim())
const oldest = (read, slug) => read().journal.voyages.find(v => v.slug === slug).oldest

const step = (id, status) => ({ id, title: 'private title', status })
const held = (id, on, role = 'engineer', last_kind = 'assignment') => ({ entry: id, step: on, holder: { role }, level: 'recorded', last_kind, last_recorded_at: at })
const going = (v, steps, assignments, more = {}) => ({ ...briefOf(v, []), plan: { entry: 've_plan', revision: 1, steps }, assignments, ...more })
const back = assignment => ({ entry: 've_back', assignment, outcome: 'private outcome' })
const hands = (read, slug) => read().journal.voyages.find(v => v.slug === slug).inHand

test('another Voyage shows its oldest owner question and nothing that could answer it', async t => {
  const shown = { ...summary, waiting: 1 }, asked = row('asked', 2)
  fixture({ voyages: [shown, asked, row('clear', 0), row('unknown', undefined)], briefs: { 'build-marlotte': { ...brief, voyage: shown },
    asked: briefOf(asked, [ask('Newest?', 'No'), ask('Oldest?', 'Yes'), ask('Not yours?', 'No', 'architecture-principal')]) } }); mode('')
  const from = calls().length
  const { port, read, changes } = await opened()
  t.after(() => port.close())
  assert.equal(oldest(read, 'asked'), undefined, 'The Voyage shown is not held up')
  await until('the question', () => oldest(read, 'asked'))
  assert.deepEqual(oldest(read, 'asked'), { question: 'Oldest?', recommendation: 'Yes' })
  assert(!JSON.stringify(read().journal.voyages).includes('ve_secret'))
  assert.equal(changes.length, 2, 'Announced once more, when the question came')
  // The Voyage shown, one with none and one with an unknown count are never asked about.
  assert.deepEqual(read().journal.voyages.filter(v => v.oldest).map(v => v.slug), ['asked'])
  const sent = since(from)
  assert.deepEqual(sent.filter(s => s.startsWith('voyage.brief')).sort(), ['voyage.brief asked', 'voyage.brief build-marlotte'])
  assert(sent.filter(s => s.startsWith('voyage.entries')).every(s => s === 'voyage.entries build-marlotte'), 'No other Voyage’s entries')
})

test('Voyages never read are read once each, one at a time, before the next poll; then an unchanged poll is one list', async t => {
  const others = ['a', 'b', 'c', 'd', 'e'].map((s, i) => row(s, i % 2, { started: true }))
  const briefs = Object.fromEntries(others.map(v => [v.voyage, going(v, [step('a', 'running')], [held('ve_a', 'a')], { decisions: v.waiting ? [ask('Ask ' + v.voyage + '?')] : [] })]))
  fixture({ voyages: [summary, ...others], briefs: { 'build-marlotte': brief, ...briefs } }); mode('')
  let read
  const from = calls().length
  const port = await journal.open({ buildPlan: { journal: binding() } }, (n, fn) => { if (n === 'operator-read') read = fn }, () => {}, { poll: 1500 })
  t.after(() => port.close())
  await until('all five', () => others.every(v => hands(read, v.voyage)))
  const log = since(from)
  assert.deepEqual(log.filter(s => /brief [a-e]$/.test(s)), ['b', 'd', 'a', 'c', 'e'].map(s => 'voyage.brief ' + s), 'Questions first, and each once')
  assert.equal(log.filter(s => s === 'voyage.list').length, 1, log.join())
  const quiet = calls().length
  await new Promise(r => setTimeout(r, 3300))
  const after = since(quiet)
  assert(after.length >= 2 && after.every(s => s === 'voyage.list'), after.join())
})

test('a long list is read through in a few announcements, not one a Voyage, and the last says it all', async t => {
  const others = Array.from({ length: 30 }, (_, i) => row('v' + i, 0, { started: true }))
  fixture({ voyages: [summary, ...others], briefs: { 'build-marlotte': brief, ...Object.fromEntries(others.map(v => [v.voyage, going(v, [step('a', 'running')], [held('ve_a', 'a')])])) } }); mode('')
  const start = Date.now(), { port, read, changes } = await opened()
  t.after(() => port.close())
  await until('all of them', () => others.every(v => hands(read, v.voyage)))
  const most = 3 + (Date.now() - start) / 500
  assert(changes.length <= most, `${changes.length} announcements, at most ${most}`)
})

test('a first read that fails leaves the rest to the polls', async t => {
  const others = ['a', 'b'].map(s => row(s, 0, { started: true }))
  fixture({ voyages: [summary, ...others], briefs: { 'build-marlotte': brief, b: going(others[1], [step('a', 'running')], [held('ve_a', 'a')]) }, fail: { a: 'unreachable' } }); mode('')
  const from = calls().length, { port, read } = await opened()
  t.after(() => port.close())
  await until('the failure', () => since(from).includes('voyage.brief a'))
  await new Promise(r => setTimeout(r, 200))
  assert.equal(since(from).includes('voyage.brief b'), false)
  await port.refresh()
  await until('the other', () => hands(read, 'b'))
})

test('a question the brief can’t establish leaves the count alone, and isn’t asked for again', async t => {
  const v = row('asked', 1)
  const cases = {
    omitted: { briefs: briefOf(v, [ask('Newer?')], 1) },
    'a different count': { briefs: briefOf(v, [ask('One?'), ask('Two?')]) },
    'a changed record': { briefs: briefOf({ ...v, through: seq + 9 }, [ask('Later?')]) },
    'another Voyage': { briefs: briefOf({ ...v, voyage: 'elsewhere' }, [ask('Theirs?')]) },
    'another scope': { briefs: briefOf({ ...v, scope: 'mission:other' }, [ask('Theirs?')]) },
    'no text': { briefs: briefOf(v, [ask('  …')]) },
    'redacted text': { briefs: briefOf(v, [ask('[redacted]')]) },
    'a malformed question': { briefs: briefOf(v, [ask({ html: 'x' })]) },
    'a malformed omission': { briefs: briefOf(v, [ask('One?')], '0') },
    'no decisions': { briefs: { voyage: v } },
    unreachable: { fail: 'unreachable' }, outdated: { fail: 'outdated' }, garbled: { fail: 'garbled' },
  }
  for (const [name, c] of Object.entries(cases)) await t.test(name, async () => {
    fixture({ voyages: [summary, v], briefs: { 'build-marlotte': brief, asked: c.briefs }, fail: { asked: c.fail } }); mode('')
    const from = calls().length
    const { port, read, changes } = await opened()
    const tries = () => since(from).filter(s => s === 'voyage.brief asked').length
    await until('the read', () => tries() === 1)
    await new Promise(r => setTimeout(r, 150))
    await port.refresh(); await new Promise(r => setTimeout(r, 150))
    const now = read().journal
    assert.equal(now.lost, undefined, 'The Voyage shown stays current')
    assert.equal(now.state, 'ready')
    assert.deepEqual([now.voyages[1].waiting, now.voyages[1].oldest], [1, undefined])
    assert.equal(tries(), 1)
    assert.equal(changes.length, 1)
    await port.close()
  })
})

test('a redacted recommendation is left out and the question stays', async t => {
  const v = row('asked', 1)
  fixture({ voyages: [summary, v], briefs: { 'build-marlotte': brief, asked: briefOf(v, [ask('Keep it?', '[redacted]')]) } }); mode('')
  const { port, read } = await opened()
  t.after(() => port.close())
  await until('the question', () => oldest(read, 'asked'))
  assert.deepEqual(oldest(read, 'asked'), { question: 'Keep it?' })
})

test('a question leaves as soon as its Voyage changes, stays as last seen when lost, and is read anew', async t => {
  const v = row('asked', 1), set = (list, b) => fixture({ voyages: [summary, ...list], briefs: { 'build-marlotte': brief, asked: b } })
  set([v], briefOf(v, [ask('First?')])); mode('')
  const { port, read } = await opened()
  t.after(() => port.close())
  await until('the first', () => oldest(read, 'asked')?.question === 'First?')
  mode('down'); await port.refresh()
  assert.equal(read().journal.lost, 'unreachable')
  assert.equal(oldest(read, 'asked').question, 'First?')
  // Replaced by another question, the count the same: the old wording is gone in the same poll.
  const next = { ...v, through: v.through + 1 }
  set([next], briefOf(next, [ask('Second?')])); mode('')
  await port.refresh()
  assert.notEqual(oldest(read, 'asked')?.question, 'First?')
  await until('the second', () => oldest(read, 'asked')?.question === 'Second?')
  const none = { ...next, through: next.through + 1, waiting: 0 }
  set([none], briefOf(none, [])); await port.refresh()
  assert.equal(oldest(read, 'asked'), undefined)
  set([], brief); await port.refresh()
  assert.deepEqual(read().journal.voyages.map(x => x.slug), ['build-marlotte'])
})

test('a failed read is tried again after the recheck, and choosing the Voyage drops its summary', async t => {
  const v = row('asked', 1), full = briefOf(v, [ask('Back?')])
  fixture({ voyages: [summary, v], briefs: { 'build-marlotte': brief, asked: full }, fail: { asked: 'unreachable' } }); mode('')
  const handlers = {}, from = calls().length
  const port = await journal.open({ buildPlan: { journal: binding() } }, (n, fn) => { handlers[n] = fn }, () => {}, { poll: 60, recheck: 500 })
  t.after(() => port.close())
  await until('the failure', () => since(from).includes('voyage.brief asked'))
  fixture({ voyages: [summary, v], briefs: { 'build-marlotte': brief, asked: full } })
  await until('the retry', () => oldest(handlers['operator-read'], 'asked')?.question === 'Back?')
  assert.equal(await handlers['journal-choose'](null, 'asked'), true)
  assert.equal(oldest(handlers['operator-read'], 'asked'), undefined, 'Its decisions are shown in full instead')
})

test('another Voyage says who has a step in hand, and only while its record does', async t => {
  const v = row('busy', 0, { started: true }), run = step('a', 'running'), handbacks = [back('ve_a')], E = { role: 'engineer' }, L = { role: 'lookout' }
  const cases = {
    'a step in hand': [going(v, [run], [held('ve_a', 'a')]), [E]],
    'a Lookout’s step': [going(v, [run], [held('ve_a', 'a', 'lookout')]), [L]],
    'a Lookout and an Engineer': [going(v, [run, step('b', 'running')], [held('ve_a', 'a', 'lookout'), held('ve_b', 'b')]), [L, E]],
    'checked, not handed back': [going(v, [run], [held('ve_a', 'a', 'engineer', 'verification')]), [E]],
    'a Lookout, with steps left out': [going(v, [run], [held('ve_a', 'a', 'lookout')], { omitted: { ...brief.omitted, steps: 1 } }), [L, { role: '' }]],
    // The brief drops an accepted assignment, so an older one still open is the newest it names.
    'a newer one accepted, the plan still running': [going(v, [run], [held('ve_old', 'a')]), [E]],
    'handed back': [going(v, [run], [held('ve_a', 'a', 'engineer', 'handback')], { handbacks }), undefined],
    'handed back, then checked': [going(v, [run], [held('ve_a', 'a', 'engineer', 'verification')], { handbacks }), undefined],
    'checked, with handbacks left out': [going(v, [run], [held('ve_a', 'a', 'engineer', 'verification')], { omitted: { ...brief.omitted, handbacks: 1 } }), undefined],
    'an older assignment still open': [going(v, [run], [held('ve_a', 'a', 'engineer', 'handback'), held('ve_old', 'a')], { handbacks }), undefined],
    'running with no one on it': [going(v, [run], []), undefined],
    'not running': [going(v, ['waiting', 'queued', 'done', 'failed', 'held'].map(s => step(s, s)), ['waiting', 'queued', 'done', 'failed', 'held'].map(s => held('ve_' + s, s))), undefined],
    'no plan': [briefOf(v, []), undefined],
    'a changed record': [going({ ...v, through: seq + 9 }, [run], [held('ve_a', 'a')]), undefined],
    'another Voyage': [going({ ...v, voyage: 'elsewhere' }, [run], [held('ve_a', 'a')]), undefined],
    'a malformed assignment': [going(v, [run], [{ ...held('ve_a', 'a'), holder: null }]), undefined],
  }
  for (const [name, [b, wanted]] of Object.entries(cases)) await t.test(name, async () => {
    fixture({ voyages: [summary, v], briefs: { 'build-marlotte': brief, busy: b } }); mode('')
    const from = calls().length
    const { port, read } = await opened()
    await until('the read', () => since(from).includes('voyage.brief busy'))
    if (wanted) await until('the answer', () => hands(read, 'busy'))
    else await new Promise(r => setTimeout(r, 150))
    assert.deepEqual(hands(read, 'busy'), wanted)
    assert(!/private|ve_/.test(JSON.stringify(read().journal.voyages)), 'No step, outcome or entry crosses')
    await port.close()
  })
})

test('a light goes still as soon as its Voyage changes, and each change is read once', async t => {
  const v = row('busy', 0, { started: true }), set = (v, b) => { fixture({ voyages: [summary, v, row('idle', 0, { started: false }), row('over', 0, { started: true, status: 'done' }), row('unknown', 0)], briefs: { 'build-marlotte': brief, busy: b } }); mode('') }
  set(v, going(v, [step('a', 'running')], [held('ve_a', 'a')]))
  const from = calls().length
  const { port, read } = await opened()
  t.after(() => port.close())
  await until('at work', () => hands(read, 'busy'))
  await port.refresh(); await port.refresh(); await new Promise(r => setTimeout(r, 100))
  assert.deepEqual(since(from).filter(s => /brief/.test(s) && !/build-marlotte/.test(s)), ['voyage.brief busy'], 'Only a Voyage under way, and once')
  const next = { ...v, through: v.through + 1 }
  set(next, going(next, [step('a', 'running')], [held('ve_a', 'a', 'engineer', 'handback')], { handbacks: [back('ve_a')] }))
  await port.refresh()
  assert.equal(hands(read, 'busy'), undefined)
  await until('the second read', () => since(from).filter(s => s === 'voyage.brief busy').length === 2)
  await new Promise(r => setTimeout(r, 100))
  assert.equal(hands(read, 'busy'), undefined)
})

test('a light stays on through a new record while someone is still at work', async t => {
  const v = row('busy', 0, { started: true }), set = v => fixture({ voyages: [summary, v], briefs: { 'build-marlotte': brief, busy: going(v, [step('a', 'running')], [held('ve_a', 'a')]) } })
  set(v); mode('')
  let read
  const told = [], port = await journal.open({ buildPlan: { journal: binding() } }, (n, fn) => { if (n === 'operator-read') read = fn }, () => told.push(read && [read().journal.voyages.find(x => x.slug === 'busy').recorded, hands(read, 'busy')]), { poll: 60 })
  t.after(() => port.close())
  await until('at work', () => hands(read, 'busy'))
  const later = '2026-12-05T00:00:00Z', from = told.length
  set({ ...v, through: v.through + 1, last_recorded_at: later })
  await until('the new record', () => read().journal.voyages.find(x => x.slug === 'busy').recorded === later)
  await new Promise(r => setTimeout(r, 200))
  assert.deepEqual(told.slice(from), [[later, [{ role: 'engineer' }]]], 'Told once, still at work')
})

test('a question is read before who is at work elsewhere, and both come from one brief', async t => {
  const busy = row('busy', 0, { started: true }), both = row('both', 1, { started: true })
  fixture({ voyages: [summary, busy, both], briefs: { 'build-marlotte': brief, busy: going(busy, [step('a', 'running')], [held('ve_a', 'a')]),
    both: { ...going(both, [step('a', 'running')], [held('ve_a', 'a')]), decisions: [ask('Which?')] } } }); mode('')
  const from = calls().length
  const { port, read } = await opened()
  t.after(() => port.close())
  await until('the question', () => oldest(read, 'both'))
  assert.deepEqual(hands(read, 'both'), [{ role: 'engineer' }])
  await port.refresh()
  await until('the other', () => hands(read, 'busy'))
  assert.deepEqual(since(from).filter(s => /brief (busy|both)/.test(s)), ['voyage.brief both', 'voyage.brief busy'])
})

test('each listed Voyage keeps the scope the Engine recorded, exactly', async () => {
  fixture({ voyages: [summary, { ...summary, voyage: 'loop', scope: 'mission:operator-loop' }, { ...summary, voyage: 'odd', scope: 'Mission:x' }] }); mode('')
  const { port, read } = await opened()
  assert.deepEqual(read().journal.voyages.map(v => [v.slug, v.scope]), [['build-marlotte', 'ship'], ['loop', 'mission:operator-loop'], ['odd', 'Mission:x']])
  await port.close()
  // A list with no scope isn't one this app was built to read, so nothing is shown from it.
  const { scope, ...bare } = summary
  fixture({ voyages: [bare] })
  const bad = await opened()
  assert.notEqual(bad.read().journal.state, 'ready')
  await bad.port.close()
})

test('empty, unreachable and unreadable each say so, and show nothing invented', async () => {
  fixture({ voyages: [] }); mode('')
  assert.equal((await opened()).read().journal.state, 'empty')
  assert.match(journalHTML({ state: 'empty' }), /No Voyage recorded for this Ship\./)
  fixture(); mode('down')
  assert.equal((await opened()).read().journal.state, 'unreachable')
  assert.match(journalHTML({ state: 'unreachable' }), /The Engine isn’t answering\. Trying again…/)
  assert.match(journalHTML({ state: 'unavailable' }), /role="status">Couldn’t read the journal\.</)
  assert.equal(journalStatus({ state: 'unavailable' }), 'Couldn’t read the journal')
  assert.equal(journalStatus({ state: 'unreachable' }), 'Engine not answering')
  for (const m of ['swapped', 'imposter']) {
    mode(m)
    assert.equal((await opened()).read().journal.state, 'unavailable', m)
  }
  mode('')
  assert.equal((await opened({ cliHash: sha('other') })).read().journal.state, 'unavailable', 'A changed CLI is not run')
  // A Voyage asked for that isn't listed falls back to the newest, as no choice does.
  assert.equal((await opened({ voyage: 'elsewhere' })).read().journal.voyage.slug, 'build-marlotte')
  assert.match(journalHTML(null), /data-journal="loading".*Reading the journal…/s)
  for (const html of [journalHTML(null), journalHTML({ state: 'empty' }), journalHTML({ state: 'unreachable' })])
    assert.doesNotMatch(html, /Plan|Needs you|Nothing needs you|Handoff/)
})

test('a reply under a version it was not asked for is refused, and nothing from it is shown', async t => {
  fixture(); mode('other')
  t.after(() => mode(''))
  const o = await opened()
  t.after(() => o.port.close())
  const v = o.read().journal
  assert.equal(v.state, 'unavailable')
  assert.deepEqual(Object.keys(v), ['state'], 'No Voyage, list or brief from the reply')
  assert.doesNotMatch(journalHTML(v), /Build Marlotte|Dogfood|Plan|Needs you/)
  // A Voyage read under its pins and then answered otherwise keeps its last good read, marked as such.
  mode('')
  const p = await opened()
  t.after(() => p.port.close())
  assert.equal(p.read().journal.state, 'ready')
  mode('other')
  await p.port.refresh()
  assert.equal(p.read().journal.state, 'ready')
  assert.equal(p.read().journal.lost, 'unavailable')
})

test('a malformed entry is refused, not partly shown', async () => {
  fixture({ entries: [...entries, { ...handoff, id: 've_x', seq: 99, level: 'trusted' }] }); mode('')
  assert.equal((await opened()).read().journal.state, 'unavailable')
})

test('a handback sent back reads as sent back, with the newest reason and who sent it', async () => {
  const first = e('return', { assignment: d1.id, handback: d1back.id, reason: 'Screens missing.' }, { caller: 'person:owner' })
  const second = e('return', { assignment: d1.id, handback: d1back.id, reason: 'Screens and tests missing.' }, { caller: 'person:owner', supersedes: first.id })
  fixture({ entries: [...entries, first, second] }); mode('')
  const { read } = await opened()
  const v = read().journal
  const a = v.steps.find(s => s.assignment?.entry === d1.id).assignment
  assert.deepEqual(a.handback.returned, { reason: 'Screens and tests missing.', level: 'recorded', by: 'owner', agent: false, at })
  assert.equal(a.accepted, undefined, 'Sent back is not accepted')
  const html = whole(v)
  assert.match(html, /<h3>Sent back by you<\/h3>\s*<p data-outcome>Screens and tests missing\.<\/p>/)
  assert.doesNotMatch(html, /Screens missing\./, 'The superseded reason is not shown')
  assert.match(text(html.match(/<article data-step="d1".*?<p data-verification>.*?<\/p>/s)[0]), /Sent back/)
  // An accepted assignment's handback isn't called sent back, and a return of an older handback says nothing of the newest.
  const later = e('handback', { assignment: d1.id, outcome: 'Screens added.', commits: [], claims: [] }, { caller: 'agent:desktop-implementer' })
  fixture({ entries: [...entries, first, second, later] })
  const b = (await opened()).read().journal.steps.find(s => s.assignment?.entry === d1.id).assignment
  assert.equal(b.handback.entry, later.id)
  assert.equal(b.handback.returned, undefined)
})

test('an Engine without voyage.entries version 2 is named as needing an update, not as unreadable', async () => {
  fixture(); mode('old')
  const v = (await opened()).read().journal
  assert.deepEqual(Object.keys(v), ['state'])
  assert.equal(v.state, 'outdated')
  // In plain words, with what to do, and no method or version from inside the Engine.
  const html = journalHTML(v)
  assert.match(html, /role="status">The Engine is older than this version of Marlotte, so it can’t show the journal\. Update the Engine and the journal appears here\.</)
  assert.doesNotMatch(html, /voyage\.entries|version 2|desktop/)
  assert.equal(journalStatus(v), 'Engine needs updating')
  // Any other refusal is still just unreadable.
  mode('other')
  assert.equal((await opened()).read().journal.state, 'unavailable')
  mode('')
})

test('a time from before midnight reads with its date once the day has turned', () => {
  const late = new Date(2026, 11, 16, 23, 50), next = new Date(2026, 11, 17, 0, 10)
  const time = late.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  assert.equal(when(late.toISOString(), new Date(2026, 11, 16, 23, 55)), time, 'The same day reads as its time')
  assert.equal(when(late.toISOString(), next), late.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + time)
  // Through the page's clock, as journalHTML reads it.
  const saved = clock.now
  clock.now = () => next
  try { assert.equal(when(late.toISOString()), late.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + time) }
  finally { clock.now = saved }
})

// A failed assertion inside a fast-polling test must not keep the run alive.
test('a failing poll test still lets the run exit', () => {
  const dir = fs.mkdtempSync(join(fs.realpathSync(tmpdir()), 'hang-'))
  const child = join(dir, 'child.cjs')
  fs.writeFileSync(child, `
const { test } = require('node:test'), assert = require('node:assert/strict')
const journal = require(${JSON.stringify(join(__dirname, '..', 'journal.cjs'))})
test('fails mid-poll', async t => {
  const port = await journal.open({ buildPlan: { journal: ${JSON.stringify(binding())} } }, () => {}, () => {}, { poll: 10 })
  t.after(() => port.close())
  await new Promise(r => setTimeout(r, 50))
  assert.fail('on purpose')
})
`)
  const started = Date.now()
  const r = require('node:child_process').spawnSync(process.execPath, ['--test', '--test-timeout=10000', child], { encoding: 'utf8', timeout: 20000, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT')) })
  fs.rmSync(dir, { recursive: true, force: true })
  assert.equal(r.error, undefined, 'The child exited by itself')
  assert.equal(r.status, 1, r.stdout)
  assert.match(r.stdout, /on purpose/)
  assert(Date.now() - started < 15000)
})

// A Voyage whose plan was revised. Assignments name only a step ID, so which outcome a check
// was for is read from the plan in force when its assignment was recorded.
const revised = async (kinds, open = [], extra = {}, data = {}) => {
  const all = [voyage, ...kinds], current = all.filter(x => x.kind === 'plan').at(-1)
  fixture({ entries: all, brief: { ...brief, decisions: [], handbacks: [], handoff: undefined,
    plan: { entry: current.id, ...current.body },
    assignments: open.map(a => ({ entry: a.id, step: a.body.step, holder: a.body.holder, level: 'recorded', last_kind: 'assignment', last_recorded_at: at })), ...extra }, ...data })
  mode('')
  const { read } = await opened()
  const { journal: v } = read()
  assert.equal(v.state, 'ready')
  return v
}
const planned = (revision, ...steps) => e('plan', { revision, steps: steps.map(([id, outcome, title = 'Search']) => ({ id, title, status: 'done', ...(outcome ? { outcome } : {}) })) })
const assigned = (step = 's') => e('assignment', { step, holder: { role: 'builder' } })
const handed = a => e('handback', { assignment: a.id, outcome: 'Search built.', commits: ['abc1234'], claims: [] }, { caller: 'agent:builder' })
const checked = (a, exit_code = 0, extra = {}) => e('verification', { assignment: a.id, candidate: 'abc1234', command: 'npm test ' + a.id, exit_code, run_by: 'reviewer', independent: true, ...extra }, { caller: 'agent:reviewer' })
const accepted = a => e('acceptance', { assignment: a.id, accepted_by: 'owner', judgment: 'Search works.' })

test('a finished step that is started again says so, not how it ended before', async () => {
  const at = (revision, status, was) => e('plan', { revision, steps: [{ id: 's', title: 'Search', outcome: 'Finds by title', status }, { id: 't', title: 'Tidy', outcome: 'Tidy.', status: 'waiting' }] }, was ? { supersedes: was.id } : {})
  for (const how of ['reported', 'checked', 'accepted']) {
    const p1 = at(1, 'running'), a = assigned(), back = handed(a), more = how === 'reported' ? [] : how === 'checked' ? [checked(a)] : [checked(a), accepted(a)]
    const p2 = at(2, 'done', p1), p3 = at(3, 'running', p2), before = [p1, a, back, ...more, p2]
    const row = html => text(html.match(/<article data-step="s"[^]*?<\/article>/)[0])
    assert.doesNotMatch(row(journalHTML(await revised(before))), /Started again/, how)
    const v = await revised([...before, p3]), html = journalHTML(v)
    assert.match(row(html), /Started again/, how); assert.doesNotMatch(row(html), /Done|Needs you|Checked by|Accepted by/, how)
    // Nothing asks for a review of the result it had before, anywhere.
    for (const [where, page] of Object.entries({ voyage: html, review: reviewHTML(v), step: stepHTML(v, 's') })) assert.doesNotMatch(text(page), /Review step 1|In review|Awaiting acceptance|Not accepted yet|Accept<|Pending work/, how + ' ' + where)
    assert.doesNotMatch(text(html), /1 of 2 verified/, how)
    // Its new result is judged as any other.
    const next = handed(a)
    assert.doesNotMatch(row(journalHTML(await revised([...before, p3, next]))), /Started again/, how)
  }
})
test('a check of an earlier required outcome doesn’t verify a new one, and stays readable', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), back = handed(a), pass = checked(a), ok = accepted(a)
  const before = await revised([p1, a, back, pass, ok])
  assert.match(text(stepHTML(before, 's')), /Verified by Reviewer/)

  const p2 = planned(2, ['s', 'Finds by title and body'])
  // A late check of the old assignment was still a check of the old work.
  const late = checked(a)
  const v = await revised([p1, a, back, pass, ok, p2, late])
  for (const html of [stepHTML(v, 's'), reviewHTML(v), journalHTML(v)]) assert.doesNotMatch(text(html), /Verified by/)
  const step = text(stepHTML(v, 's'))
  assert.match(step, /Reported done/)
  assert.match(step, /Assigned before this step changed/)
  assert.match(step, /Accepted by/)
  assert.match(step, /Search built\./)
  assert.equal((step.match(/npm test /g) ?? []).length, 2)

  // Work assigned for the new outcome counts, and the old record stays in the Review,
  // also while the Engine still lists the old assignment as open.
  const a2 = assigned(), pass2 = checked(a2)
  const next = await revised([p1, a, back, pass, p2, a2, pass2], [a2, a])
  assert.equal(next.steps[0].assignment.entry, a2.id)
  assert.match(text(stepHTML(next, 's')), /Verified by Reviewer/)
  assert.match(reviewHTML(next), new RegExp(`data-review="${a.id}"`))
  assert.match(text(reviewHTML(next)), /Assigned before this step changed/)
})

test('a revision that keeps the outcome keeps its evidence', async () => {
  const first = planned(1, ['s', 'Finds by title']), a = assigned(), pass = checked(a)
  // Retitled, reordered, and changed and changed back.
  const v = await revised([first, a, pass, planned(2, ['t', 'Else'], ['s', 'Finds by title', 'Find']),
    planned(3, ['s', 'Finds by body']), planned(4, ['s', 'Finds by title'])])
  assert.match(text(stepHTML(v, 's')), /Verified by Reviewer/)
  assert.deepEqual(v.earlier, [])
})

test('a step with no recorded outcome is read by its title', async () => {
  const p1 = planned(1, ['s']), a = assigned(), pass = checked(a)
  assert.match(text(stepHTML(await revised([p1, a, pass, planned(2, ['s'])]), 's')), /Verified by/)
  assert.doesNotMatch(text(stepHTML(await revised([p1, a, pass, planned(2, ['s', undefined, 'Export'])]), 's')), /Verified by/)
  assert.doesNotMatch(text(stepHTML(await revised([p1, a, pass, planned(2, ['s', 'Finds by body'])]), 's')), /Verified by/)
})

test('the evidence of a retired step stays in the Review, outside the plan and its counts', async () => {
  const p1 = planned(1, ['s', 'Finds by title'], ['t', 'Else', 'Other']), a = assigned(), back = handed(a), pass = checked(a, 1)
  const v = await revised([p1, a, back, pass, planned(2, ['t', 'Else', 'Other'])], [a])
  assert.deepEqual(v.steps.map(s => s.id), ['t'])
  const review = reviewHTML(v)
  assert.match(review, new RegExp(`data-review="${a.id}"`))
  assert.match(text(review), /Not in the current plan/)
  assert.match(text(review), /Search built\./)
  assert.match(text(review), /Verification failed/)
  assert.doesNotMatch(review, /data-open-step="s"/)
  assert.doesNotMatch(journalHTML(v), /Search built/)
})

test('the newest independent check decides, a failure included', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), pass = checked(a), fail = checked(a, 1)
  const v = await revised([p1, a, pass, fail])
  assert.match(text(stepHTML(v, 's')), /Verification failed/)
  assert.match(text(stepHTML(v, 's')), /Reported done/)
})

// Evidence whose step can't be established: not verified, not counted, still readable.
const uncertain = (v, a) => {
  const step = stepHTML(v, 's')
  assert.doesNotMatch(text(step) + text(reviewHTML(v)) + text(journalHTML(v)), /Verified by|Assigned before this step changed/)
  assert.match(text(step), /Reported done/)
  assert.match(text(step), /Evidence may be out of date/)
  assert.equal((step.match(/data-command/g) ?? []).length, 1)
  assert.match(text(step), /Search built\./)
  assert.match(text(step), /Accepted by/)
  assert.match(reviewHTML(v), new RegExp(`data-review="${a.id}"`))
  assert.match(railWork(v), /0\/\d+ verified/)
}

test('an assignment recorded before any plan named its step isn’t given a later plan’s outcome', async () => {
  const a = assigned(), rest = [handed(a), checked(a), accepted(a)]
  uncertain(await revised([a, ...rest, planned(1, ['s', 'Finds by title'])]), a)
  const other = planned(1, ['t', 'Else']), b = assigned(), more = [handed(b), checked(b), accepted(b)]
  uncertain(await revised([other, b, ...more, planned(2, ['s', 'Finds by title'])]), b)
})

test('work assigned while its step was retired isn’t matched to an earlier or later outcome', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), p2 = planned(2, ['t', 'Else']), a = assigned(), rest = [handed(a), checked(a), accepted(a)]
  for (const outcome of ['Finds by body', 'Finds by title']) uncertain(await revised([p1, p2, a, ...rest, planned(3, ['s', outcome])]), a)
})

test('a handback waiting on the owner is still offered after its step changed', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), back = handed(a), pass = checked(a)
  const v = await revised([p1, a, back, pass, planned(2, ['s', 'Finds by body'])], [a])
  const step = stepHTML({ ...v, sitting: {} }, 's')
  assert.match(step, /data-accept="/)
  assert.match(text(step), /Assigned before this step changed/)
})

test('without the plan’s entry, a cut outcome matches nothing, whatever its lost suffix', async () => {
  const words = 'x'.repeat(279), cut = words + '…'
  // The same first 279 characters, then opposite endings, and one that really ends in "…".
  for (const was of [words + ' and keeps the file', words + ' and deletes the file', cut]) {
    const p1 = planned(1, ['s', was], ['t', 'Else']), a = assigned(), b = assigned('t'), rest = [handed(a), checked(a), accepted(a)], other = checked(b)
    const v = await revised([p1, a, b, ...rest, other], [], { plan: { entry: 've_unread', revision: 2, steps: [{ id: 's', title: 'Search', status: 'done', outcome: cut }] } })
    uncertain(v, a)
    // A step the brief doesn't list keeps its evidence, and isn't called retired.
    assert.match(reviewHTML(v), new RegExp(`data-review="${b.id}"`))
    assert.doesNotMatch(text(reviewHTML(v)), /Not in the current plan/)
  }
})

test('a journal read only in part verifies nothing, as a newer failure may be unread', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), rest = [handed(a), checked(a), accepted(a)]
  const filler = () => Array.from({ length: 5000 }, () => e('note', { text: 'Filler.' }))
  const v = await revised([p1, a, ...rest, ...filler(), checked(a, 1)], [], {}, { page: 500 })
  assert.equal(v.partial, true)
  uncertain(v, a)
  // The brief can name an assignment whose entry wasn't read: the step then shows none.
  const p2 = planned(1, ['s', 'Finds by title']), more = filler(), unread = assigned()
  const none = await revised([p2, ...more, unread], [unread], {}, { page: 500 })
  assert.equal(none.steps[0].assignment, undefined)
  assert.match(text(stepHTML(none, 's')), /Reported done[^]*No evidence recorded yet/)
})

test('a newer failure outweighs an older pass, whoever ran it, until a newer independent pass', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), back = handed(a), pass = checked(a)
  const own = checked(a, 1, { run_by: 'builder', independent: false }), ownPass = checked(a, 0, { run_by: 'builder', independent: false }), again = checked(a)
  for (const [list, wanted] of [[[pass, own], /Verification failed · Builder/], [[pass, own, ownPass], /Verification failed · Builder/],
    [[pass, own, again], /Verified by Reviewer/], [[pass, ownPass], /Verified by Reviewer/]]) {
    const v = await revised([p1, a, back, ...list])
    assert.match(text(stepHTML(v, 's')), wanted)
    assert.equal(/1\/1 verified/.test(railWork(v)), /Verified/.test(wanted.source))
  }
})

test('the newest assignment decides its step, and an older waiting handback stays answerable as its own', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), back = handed(a), pass = checked(a), b = assigned()
  // The brief lists open assignments newest first, as the Engine does.
  const v = await revised([p1, a, back, pass, b], [b, a])
  assert.equal(v.steps[0].assignment.entry, b.id)
  assert.match(railWork(v), /0\/1 verified/)
  const step = stepHTML({ ...v, sitting: {} }, 's'), [now, before] = step.split('data-prior')
  assert.match(text(now), /Reported done/)
  assert.doesNotMatch(text(now), /Verified by|Awaiting acceptance|Search built/)
  // The older one keeps its own holder, checks and answer, under its own heading.
  assert.match(text(before), /Earlier result.*Builder.*Verified by Reviewer.*Awaiting acceptance.*Search built/s)
  assert.deepEqual([...step.matchAll(/data-accept="([^"]+)"/g)].map(m => m[1]), [a.id])
  assert.equal(handbackStep(v, a.id)?.id, 's')
  assert.match(text(journalHTML({ ...v, sitting: {} })), /Review earlier work for step 1, Search/)
  assert.match(text(homeHTML({ ...v, sitting: {} })), /Review earlier work for step 1, Search/)
  assert.doesNotMatch(text(journalHTML({ ...v, sitting: {} })), /Verified by/)

  // The order the brief lists them in doesn't matter, nor whether it still lists them.
  for (const open of [[a, b], [a], []]) assert.equal((await revised([p1, a, back, pass, b], open)).steps[0].assignment.entry, b.id)
  // Accepting either one leaves the newest deciding.
  const older = await revised([p1, a, back, pass, b, accepted(a)], [b])
  assert.match(railWork(older), /0\/1 verified/)
  assert.doesNotMatch(stepHTML({ ...older, sitting: {} }, 's'), /data-prior|data-accept=/)
  const newer = await revised([p1, a, back, pass, b, handed(b), checked(b), accepted(b)], [a])
  assert.equal(newer.steps[0].assignment.entry, b.id)
  assert.match(railWork(newer), /1\/1 verified/)
  assert.match(stepHTML({ ...newer, sitting: {} }, 's'), new RegExp(`data-accept="${a.id}"`))
  // One that was sent back, or has no handback, has nothing to answer.
  assert.doesNotMatch(stepHTML(await revised([p1, a, back, e('return', { assignment: a.id, handback: back.id, reason: 'Redo.' }), b], [b, a]), 's'), /data-prior/)
  assert.doesNotMatch(stepHTML(await revised([p1, a, b], [b, a]), 's'), /data-prior/)

  // A handback for an outcome that has since changed says so and stays answerable.
  const p2 = planned(2, ['s', 'Finds by body']), c = assigned()
  const changed = stepHTML({ ...await revised([p1, a, back, pass, p2, c], [c, a]), sitting: {} }, 's').split('data-prior')
  assert.match(text(changed[1]), /Assigned before this step changed/)
  assert.match(changed[1], new RegExp(`data-accept="${a.id}"`))
  // A newer assignment the record can't place still comes before an older one it can.
  const gone = planned(2, ['t', 'Else']), lost = assigned(), again = planned(3, ['s', 'Finds by title'])
  assert.equal((await revised([p1, a, back, pass, gone, lost, again], [lost, a])).steps[0].assignment.entry, lost.id)
  // A retired step has no page, so its handback is read in the Review.
  const retired = await revised([p1, a, back, planned(2, ['t', 'Else'])], [a])
  assert.equal(handbackStep(retired, a.id), undefined)
  assert.match(reviewHTML(retired), new RegExp(`data-review="${a.id}"`))
})

test('a failure of one assignment outweighs a pass of another for the same outcome', async () => {
  const p1 = planned(1, ['s', 'Finds by title']), a = assigned(), back = handed(a), pass = checked(a), b = assigned(), fail = checked(b, 1)
  const v = await revised([p1, a, back, pass, b, fail], [b, a])
  assert.equal(v.steps[0].assignment.entry, b.id)
  const [now, before] = stepHTML({ ...v, sitting: {} }, 's').split('data-prior')
  assert.match(text(now), /Verification failed · Reviewer/)
  assert.match(text(before), /Another assignment failed verification · Reviewer/)
  assert.match(railWork(v), /0\/1 verified/)

  // Only a pass of the newest assignment verifies the step.
  assert.match(railWork(await revised([p1, a, back, pass, b, fail, checked(a)], [b, a])), /0\/1 verified/)
  assert.match(railWork(await revised([p1, a, back, pass, b, fail, checked(b)], [b, a])), /1\/1 verified/)
  // An earlier assignment's own later failure shows on it, too.
  const own = await revised([p1, a, back, pass, checked(a, 1, { run_by: 'builder', independent: false }), b], [b, a])
  assert.match(text(stepHTML(own, 's').split('data-prior')[1]), /Verification failed · Builder/)
  // A late failure of older work counts against the newer assignment shown, too.
  const late1 = await revised([p1, a, back, b, checked(b), checked(a, 1)], [b])
  assert.equal(late1.steps[0].assignment.entry, b.id)
  assert.match(text(stepHTML(late1, 's')), /Another assignment failed verification/)
  // Work for an outcome the plan has since changed says nothing about the new one.
  const p2 = planned(2, ['s', 'Finds by body']), c = assigned(), good = checked(c), late = checked(b, 1)
  assert.match(text(stepHTML(await revised([p1, a, b, p2, c, good, late], [c, b, a]), 's')), /Verified by Reviewer/)
})

function reviewFixture(a, extra={}, other=[]) {
  const current = {...summary,entries:3,through:a.seq}
  fixture({voyages:[current,...other],entries:[voyage,plan,a],briefs:{
    'build-marlotte':{...brief,voyage:current,handbacks:[],decisions:[],handoff:undefined,
      assignments:[{...brief.assignments[0],entry:a.id,last_kind:'assignment'}],...extra},
    ...Object.fromEntries(other.map(v=>[v.voyage,briefOf(v,[])]))
  }})
}

test('a main-only review follows one current assignment and never revives after selection loss', async () => {
  const otherVoyage = row('different',0)
  const set = (assignment=d1,extra={}) => reviewFixture(assignment,extra,[otherVoyage])
  set()
  mode('')
  const {port,handlers} = await opened()
  const pin = () => port.pinAssignment('d1',d1.id,d1.body.holder.role)
  assert.throws(()=>port.pinAssignment('d1',d1.id,'first-mate'))
  assert.throws(()=>port.pinAssignment('r1',d1.id,d1.body.holder.role))
  assert.throws(()=>port.pinAssignment('d1',r1.id,d1.body.holder.role))
  const first = pin()
  assert.throws(pin)
  await port.refresh()
  assert.equal(first.current(),true)
  const switching = handlers['journal-choose'](null,'different')
  assert.equal(first.signal.aborted,true)
  await switching
  await handlers['journal-choose'](null,summary.voyage)
  assert.equal(first.current(),false)
  const second = pin()
  first.release()
  assert.equal(second.current(),true)
  set(e('assignment',d1.body))
  await port.refresh()
  assert.equal(second.signal.aborted,true)
  assert.throws(pin)
  set()
  await port.refresh()
  const third = pin()
  mode('down')
  await port.refresh()
  assert.equal(third.signal.aborted,true)
  assert.throws(pin)
  mode('')
  set(d1,{voyage:{...summary,entries:4,through:d1.seq+1}})
  await port.refresh()
  assert.throws(pin)
  set(d1,{voyage:{...summary,entries:4,through:d1.seq}})
  await port.refresh()
  assert.throws(pin)
  set(d1,{handbacks:brief.handbacks})
  await port.refresh()
  assert.throws(pin)
  set(d1,{omitted:{...brief.omitted,assignments:1}})
  await port.refresh()
  assert.throws(pin)
  set()
  await port.refresh()
  const fourth = pin()
  port.dismiss()
  assert.equal(fourth.signal.aborted,true)
  const fifth = pin()
  await port.close()
  assert.equal(fifth.signal.aborted,true)
  assert.throws(pin)
})

test('switching the observed assignment while a review is open aborts a late Allow once', async () => {
  const {assignmentReview} = require('../pilot-turn.cjs')
  const {connector} = require('../text-connector.cjs')
  const {EventEmitter} = require('node:events')
  const parent = Object.assign(new EventEmitter(),{isDestroyed:()=>false})
  const root = join(base,'source'), stage = join(base,'copy'), cwd = join(base,'isolated')
  for (const path of [root,stage,cwd]) fs.mkdirSync(path,{mode:0o700})
  const relative = 'source.cjs'
  fs.writeFileSync(join(root,relative),'const first = 1')
  const set = a => reviewFixture(a)
  set(d1)
  mode('')
  const {port,handlers} = await opened()
  parent.webContents = {}
  const choice = {step:'d1',entry:d1.id,role:d1.body.holder.role}
  const options = {parent,root,stage,relative,current:()=>true,task:'Change one to two',
    signal:new AbortController().signal}
  assert.throws(()=>assignmentReview(port,choice,{...options,signal:undefined}))
  const caller = new AbortController()
  const cancelled = assignmentReview(port,choice,{...options,signal:caller.signal})
  caller.abort()
  assert.throws(()=>cancelled.pick(connector.session({isolatedWorktree:cwd})))
  // The picker resolves after the journal changed. No source is sent.
  const late = assignmentReview(port,choice,options)
  let selectLate
  const picking = late.pick(connector.session({isolatedWorktree:cwd}),async ()=>
    new Promise(resolve=>{selectLate=resolve}))
  assert.equal(typeof selectLate,'function')
  set(e('assignment',d1.body))
  await port.refresh()
  selectLate({canceled:false,filePaths:[join(root,relative)]})
  assert.equal(await picking,null)
  set(d1)
  await port.refresh()
  const pick = async ()=>({canceled:false,filePaths:[join(root,relative)]})
  const review = assignmentReview(port,choice,options)
  let showing, openedSheet
  const visible = new Promise(resolve=>{openedSheet=resolve})
  const turn = await review.pick(connector.session({isolatedWorktree:cwd}),pick,async (_,p)=>{
    showing = p
    openedSheet()
    return new Promise(resolve=>p.signal.addEventListener('abort',()=>resolve({response:1})))
  })
  const {id} = JSON.parse(JSON.parse(turn.line).message.content[0].text.split('\n')[1])
  const session_id = 'fixture'
  const text = JSON.stringify([id,'const first = 2'])
  const rows = [
    {type:'system',subtype:'init',session_id,permissionMode:'default',model:'fixture',cwd,
      apiKeySource:'none',tools:[],mcp_servers:[],plugins:[]},
    {type:'assistant',session_id,message:{content:[{type:'text',text}]}},
    {type:'result',session_id,subtype:'success',is_error:false,result:text}
  ]
  assert.ok(turn.push(Buffer.from(rows.map(x=>JSON.stringify(x)+'\n').join(''))))
  const outcome = turn.close({code:0,signal:null})
  const proposed = handlers['operator-read'](parent.webContents).journal
  assert.equal(proposed.localChange.copy,'proposed')
  assert.equal(proposed.localChange.check,'not-run')
  assert.match(journalHTML(proposed),/data-open-step="d1" data-review-changes>Review changes · 1 proposed file/)
  assert.match(journalHTML(proposed),/Your project is unchanged/)
  assert.doesNotMatch(journalHTML(proposed),/Nothing needs you/)
  assert.doesNotMatch(journalHTML({...proposed,lost:true}),/data-review-changes/)
  assert.doesNotMatch(journalHTML(proposed),/Syntax passed/)
  assert.match(stepHTML(proposed,'d1'),/Review proposed change/)
  assert.equal(handlers['operator-read']({}).journal.localChange,undefined)
  assert.deepEqual(fs.readdirSync(stage),[])
  const item = review.decisionItem()
  assert.equal(item.click(null,{}),false)
  assert.equal(showing,undefined)
  assert.equal(item.click(null,parent),true)
  assert.equal(item.click(null,parent),false)
  await Promise.race([visible,outcome])
  assert.equal(showing.signal.aborted,false)
  const replacement = e('assignment',d1.body)
  set(replacement)
  await port.refresh()
  assert.equal(showing.signal.aborted,true)
  assert.deepEqual(await outcome,{status:'denied'})
  assert.deepEqual(fs.readdirSync(stage),[])
  assert.equal(fs.readFileSync(join(root,relative),'utf8'),'const first = 1')
  assert.throws(()=>assignmentReview(port,choice,options))
  const locks = join(base,'pilot-locks')
  fs.mkdirSync(locks,{mode:0o700})
  for (const mode of ['signal','lease','refresh','lock-read','lock-refresh']) {
    const lease = new AbortController()
    let active = true
    const expiring = assignmentReview(port,{...choice,entry:replacement.id},
      {...options,current:()=>active,signal:lease.signal},mode.startsWith('lock-') ? pin=>{
        const lock=require('../crew-supervisor.cjs').reserveWorktree(locks,'engineer',root)
        pin.signal.addEventListener('abort',lock.close,{once:true})
        return {root,stage,current:()=>pin.current() && lock.current()}
      } : undefined)
    let dialogs = 0
    const draft = await expiring.pick(connector.session({isolatedWorktree:cwd}),pick,async ()=>{dialogs++;return {response:1}})
    const tag = JSON.parse(JSON.parse(draft.line).message.content[0].text.split('\n')[1]).id
    draft.push(Buffer.from(rows.map(x=>JSON.stringify(x).replace(id,tag)+'\n').join('')))
    const end = draft.close({code:0,signal:null})
    assert.equal(handlers['operator-read'](parent.webContents).journal.localChange.copy,'proposed')
    if (mode === 'signal') lease.abort()
    else if (mode.startsWith('lock-')) fs.unlinkSync(join(locks,'engineer.lock'))
    else active = false
    if (mode==='lock-refresh') {
      await port.refresh()
      assert.deepEqual(await Promise.race([end, new Promise(resolve=>setImmediate(()=>resolve(null)))]),{status:'denied'})
    }
    assert.equal(handlers['operator-read'](parent.webContents).journal.localChange,undefined)
    if (mode === 'refresh') await port.refresh()
    else assert.equal(expiring.decisionItem().click(null,parent),false)
    assert.deepEqual(await end,{status:'denied'})
    assert.equal(dialogs,0)
    assert.deepEqual(fs.readdirSync(stage),[])
  }
  // The backing journal can change while the owner reads the comparison,
  // before the observer delivers an update. Do not ask about the old work.
  const stale = assignmentReview(port,{...choice,entry:replacement.id},options)
  let staleSheets = 0
  const old = await stale.pick(connector.session({isolatedWorktree:cwd}),pick,async()=>{
    staleSheets++
    return {response:0}
  })
  const oldId = JSON.parse(JSON.parse(old.line).message.content[0].text.split('\n')[1]).id
  old.push(Buffer.from(rows.map(x=>JSON.stringify(x).replace(id,oldId)+'\n').join('')))
  const pending = old.close({code:0,signal:null})
  set(e('assignment',d1.body))
  assert.equal(stale.decisionItem().click(null,parent),true)
  assert.deepEqual(await pending,{status:'denied'})
  assert.equal(staleSheets,0)
  assert.equal(handlers['operator-read'](parent.webContents).journal.localChange,undefined)
  assert.deepEqual(fs.readdirSync(stage),[])
  set(replacement)
  await port.refresh()
  const now = assignmentReview(port,{...choice,entry:replacement.id},options)
  review.stop()
  assert.throws(()=>assignmentReview(port,{...choice,entry:replacement.id},options))
  const dialogs = []
  let allow = true
  const approved = await now.pick(connector.session({isolatedWorktree:cwd}),pick,async (_,p)=>{
    dialogs.push(p.buttons[1])
    return {response:allow || p.buttons[1] === 'Review check' ? 1 : 0}
  })
  const nextId = JSON.parse(JSON.parse(approved.line).message.content[0].text.split('\n')[1]).id
  assert.ok(approved.push(Buffer.from(rows.map(x=>JSON.stringify(x).replace(id,nextId)+'\n').join(''))))
  const ready = approved.close({code:0,signal:null})
  assert.equal(now.decisionItem().click(null,parent),true)
  const result = await ready
  assert.equal(result.status,'staged')
  const snapshot = () => handlers['operator-read'](parent.webContents).journal
  const shown = snapshot()
  assert.equal(shown.localChange.check,result.check)
  assert.equal(shown.localChange.newText,'const first = 2')
  assert.equal(shown.localChange.entry,replacement.id)
  assert.equal(handlers['operator-read']({}).journal.localChange,undefined)
  assert.match(journalHTML(shown),/data-local-change/)
  for (const copy of ['proposed','unknown']) {
    const missing = {...shown,localChange:{...shown.localChange,copy,check:'passed'}}
    assert.doesNotMatch(journalHTML(missing),/data-local-change|Syntax passed/)
    assert.doesNotMatch(stepHTML(missing,'d1'),/data-pilot-review/)
  }
  assert.doesNotMatch(journalHTML(shown),/const first/)
  assert.match(stepHTML(shown,'d1'),/data-pilot-review/)
  assert.doesNotMatch(stepHTML(shown,'r1'),/data-pilot-review/)
  assert.doesNotMatch(stepHTML({...shown,lost:'unreachable'},'d1'),/data-pilot-review/)
  await port.refresh()
  assert.equal(snapshot().localChange.entry,replacement.id)
  const again = handlers['journal-recheck']
  const ticket = shown.localChange.ticket
  assert.ok(ticket)
  assert.match(stepHTML(shown,'d1'),/Run syntax check again/)
  assert.equal(await again({},ticket),false)
  assert.equal(await again(parent.webContents,'wrong'),false)
  assert.deepEqual(dialogs,['Stage copy once','Check once'])
  const repeating = again(parent.webContents,ticket)
  assert.equal(snapshot().localChange.replay,'pending')
  assert.equal(await again(parent.webContents,ticket),false)
  assert.equal(await repeating,true)
  assert.deepEqual(dialogs.slice(2),['Review check','Check once'])
  assert.equal(await again(parent.webContents,ticket),false)
  const finished = snapshot()
  assert.deepEqual(finished.localChange.runs,[result.check,result.check])
  assert.match(stepHTML(finished,'d1'),/Same result as before/)
  allow = false
  assert.equal(await again(parent.webContents,finished.localChange.ticket),true)
  assert.deepEqual(snapshot().localChange.runs,finished.localChange.runs)
  assert.equal(snapshot().localChange.replay,'skipped')
  const n = dialogs.length
  fs.writeFileSync(join(stage,relative),'const first = 3')
  assert.equal(await again(parent.webContents,snapshot().localChange.ticket),false)
  assert.equal(snapshot().localChange.replay,'expired')
  assert.doesNotMatch(journalHTML(snapshot()),/Syntax passed/)
  assert.doesNotMatch(stepHTML(snapshot(),'d1'),/data-pilot-review/)
  assert.match(stepHTML(snapshot(),'d1'),/Previous syntax checks/)
  assert.equal(dialogs.length,n)
  assert.equal(snapshot().localChange.ticket,undefined)
  assert.equal(fs.readFileSync(join(root,relative),'utf8'),'const first = 1')
  set(d1)
  await port.refresh()
  assert.equal(snapshot().localChange,undefined)
  set(replacement)
  await port.refresh()
  assert.equal(snapshot().localChange,undefined)
  now.stop()
  await port.close()
})

test('a repeat refreshes before opening, follows cancellation immediately and checks again after approval',async ()=>{
  reviewFixture(d1)
  mode('')
  const {port,handlers} = await opened()
  const sender = {}
  const replay = handlers['journal-recheck']
  const show = (repeat,signal) => {
    const pin=port.pinAssignment('d1',d1.id,d1.body.holder.role)
    pin.present(sender,{relative:'main.cjs',copy:'saved',oldText:'a',newText:'b',check:'passed'},signal,repeat)
    pin.release()
    return handlers['operator-read'](sender).journal.localChange.ticket
  }
  let ran = false
  const old = show(async ()=>{ran=true;return 'passed'})
  reviewFixture(e('assignment',d1.body))
  assert.equal(await replay(sender,old),false)
  assert.equal(ran,false)
  reviewFixture(d1)
  await port.refresh()
  const caller=new AbortController()
  const {promise,resolve}=Promise.withResolvers()
  const held=show(async pin=>{
    resolve(pin)
    return new Promise(done=>pin.signal.addEventListener('abort',()=>done('not-run')))
  },caller.signal)
  const waiting=replay(sender,held)
  const fresh=await promise
  caller.abort()
  assert.ok(fresh.signal.aborted)
  assert.equal(await waiting,false)
  const changed=show(async (_pin,confirm)=>{
    reviewFixture(e('assignment',d1.body))
    await confirm()
    ran=true
    return 'passed'
  })
  assert.equal(await replay(sender,changed),false)
  assert.equal(ran,false)
  assert.equal(handlers['operator-read'](sender).journal.localChange,undefined)
  await port.close()
})

test('a reassignment during the last check withdraws the result without waiting for a poll',async()=>{
  reviewFixture(d1)
  mode('')
  const {port,handlers}=await opened()
  const sender={}
  const read=()=>handlers['operator-read'](sender).journal.localChange
  try {
    const pin=port.pinAssignment('d1',d1.id,d1.body.holder.role)
    pin.present(sender,{relative:'main.cjs',copy:'saved',oldText:'a',newText:'b',check:'failed'},undefined,async()=>{
      reviewFixture(e('assignment',d1.body))
      return 'passed'
    })
    pin.release()
    const ticket=read().ticket
    assert.equal(await handlers['journal-recheck'](sender,ticket),false)
    assert.equal(read(),undefined)
    assert.equal(await handlers['journal-recheck'](sender,ticket),false)
  } finally {await port.close();fixture()}
})

test('file recheck binds the handback and links only the same bytes on the same revision', async () => {
  const refs = r1back.refs.slice(0, 2)
  const check = { ...r1check, refs:[refs[0], { ...refs[1], sha256:sha('other') }] }
  const data = entries.map(x => x.id === check.id ? check : x)
  fixture({ entries:data }); mode('')
  const { read, handlers, port, changes } = await opened()
  const again = ticket => handlers['journal-recheck']({},ticket)
  const page = () => stepHTML(read().journal, 'r1')
  const ticket = read().journal.steps[0].assignment.files.ticket
  assert.match(ticket,/^files-[a-f0-9]{64}$/)
  assert.equal(await again(ticket+'x'),false)
  assert.equal(await again(join(repo,'same.rs')),false)
  assert.match(page(), /1 of 4 match the recorded version/)
  assert.equal(page().match(/data-file-suite/g)?.length,1)
  assert.equal(await again(ticket),true)
  assert.match(page(), /Recheck 1 · 1 of 4/)
  const path = join(repo,'same.rs')
  try {
    fs.writeFileSync(path,'diff')
    assert.equal(await again(ticket),true)
    assert.match(page(), /Recheck 2 · 0 of 4/)
    assert.match(page(), /Passed on original/)
    assert.equal(await again(ticket),true)
    assert.match(page(), /Recheck 3 · 0 of 4/)
    const before = changes.length
    fixture({ entries:data, brief:{ ...brief,voyage:{ ...summary,entries:summary.entries+1 } } })
    assert.equal(await again(ticket),false)
    assert.ok(changes.length > before)
    const hidden = changes.length
    assert.doesNotMatch(page(),/data-recheck="files-|Recheck 3/)
    fixture({ entries:data })
    await port.refresh()
    assert.ok(changes.length > hidden)
    fixture({ entries:data.map(x => x.id === r1back.id ? {...x,body:{...x.body,commits:['another']}} : x) })
    assert.equal(await again(ticket),false)
    assert.doesNotMatch(page(),/data-file-suite|Recheck 2/)
    mode('imposter')
    await port.refresh()
    assert.doesNotMatch(page(),/data-recheck="files-/)
    assert.equal(await again(ticket),false)
  } finally { fs.writeFileSync(path,'same');mode('');fixture() }
})

test('a messaging-only dialogue must match the enrolled Ship, Engine home and selected Voyage before opening or sending',async()=>{
  fixture(); mode('')
  const ship='example', voyage=summary.voyage
  const settings={ship,home,repo}
  for(const folder of [home+'.crew-hosts',home+'.crew-worktrees']){
    fs.mkdirSync(folder,{mode:0o700})
    fs.mkdirSync(join(folder,ship),{mode:0o700})
  }
  require('./fixture-enroll.cjs').enroll(settings)
  const storage={...settings,...require('../crew-state.cjs').stage(settings)}
  const {port,read,handlers:journalHandlers}=await opened({crew:storage,voyage})
  const v=read().journal
  const scope={ship,home,crewStorageId:storage.crewStorageId,voyage,workKey:v.workKey}
  const valid=await port.pinDialogue(scope)
  assert.equal(valid(),true)
  assert.ok((await port.pinDialogue({...scope,workKey:v.steps[0].messageKey}))())
  for(const over of [{ship:'other'},{crewStorageId:'other'},{home:home+'-other'},{voyage:'other'},{workKey:'other'}])
    assert.equal(await port.pinDialogue({...scope,...over}),undefined)
  const status=await opened({statusShip:ship,voyage})
  assert.equal(await status.port.pinDialogue(scope),undefined)
  const config={statusShip:ship,voyage}
  // Package data alone must never opt the status window into sending.
  const untrusted=await opened({...config,externalDialogue:storage})
  assert.equal(await untrusted.port.pinDialogue(scope),undefined)
  for(const over of [{ship:'other'},{repo:repo+'-other'},{home:home+'-other'},{crewStorageId:'other'}])
    await assert.rejects(opened(config,undefined,{...storage,...over}))
  for(const other of [{voyage},{statusShip:ship},{voyage,crew:storage}])
    await assert.rejects(opened(other,undefined,storage))
  const candidate={...storage}
  const external=await opened(config,undefined,candidate)
  candidate.ship='changed'
  assert.equal(external.port.sitting,undefined)
  assert.equal(external.read().journal.workKey,v.workKey)
  const live=await external.port.pinDialogue(scope)
  assert.equal(live(),true)
  for(const over of [{ship:'other'},{crewStorageId:'other'},{home:home+'-other'},{voyage:'other'},{workKey:'other'}])
    assert.equal(await external.port.pinDialogue({...scope,...over}),undefined)
  // An identical replacement path must not inherit the enrollment.
  fs.renameSync(storage.state,storage.state+'-saved')
  try {
    fs.mkdirSync(storage.state,{mode:0o700})
    assert.equal(live(),false)
    assert.equal(await external.port.pinDialogue(scope),undefined)
  } finally {
    fs.rmdirSync(storage.state)
    fs.renameSync(storage.state+'-saved',storage.state)
  }
  await external.port.close()
  assert.equal(live(),false)
  const ordinary=await opened({voyage})
  assert.equal(await ordinary.port.pinDialogue(scope),undefined)
  // Exercise the actual journal pin at the host boundary. The Engine here
  // only needs to answer the roster and initial empty thread reads.
  const engine=require('./fakes/thread-engine.cjs').fakeThreadEngine({ship})
  const name='engineer',peer=engine.role(name),seat=engine.bind(peer)
  const owner=engine.transportFor(engine.OWNER)
  let calls=0
  const transport=async req=>{
    calls++
    assert.notEqual(req.op,'threads.post_to_holder')
    if(req.op!=='crew.roles')return owner(req)
    const reply=await owner({op:'threads.list',v:1,input:{scope:{ship,voyage}}})
    reply.receipt.op='crew.roles'
    reply.result={roles:[{ship,name,role:{id:peer},holder:seat}]}
    return reply
  }
  const sender={},handlers={}
  const serve=over=>require('../voyage-dialogue-host.cjs').serveDialogue({
    target:{...scope,...seat,storage,name,peer,title:'Engineer',conversation:1,
      current:()=>true,transport,...over},pinDialogue:port.pinDialogue,
    accepts:who=>who===sender,changed:()=>{},handle:(k,fn)=>{handlers[k]=fn}
  })
  await assert.rejects(serve({voyage:'other'}),/Work unavailable/)
  await assert.rejects(serve({storage:{...storage,crewStorageId:'other'}}),/Work unavailable/)
  assert.equal(calls,0)
  const host=await serve({})
  assert.equal(handlers['crew-read'](sender).state,'ready')
  assert.equal(handlers['crew-read']({}).state,'unavailable')
  const reads=calls
  fixture({brief:{...brief,voyage:{...summary,entries:summary.entries+1,through:summary.through+1}}})
  const result=await handlers['crew-act'](sender,{action:'send',role:name,conversation:1,workKey:v.workKey,text:'Do not send'})
  assert.deepEqual(result,{refused:'work'})
  assert.equal(calls,reads)
  assert.equal(handlers['crew-read'](sender).state,'unavailable')
  host.close()
  assert.equal(await port.pinDialogue(scope),undefined)
  assert.equal(valid(),false)
  fixture()

  // A complete, readable new plan also invalidates a send made from the old one.
  await port.refresh()
  const nextHost=await serve({})
  const before=calls
  const updated={...plan,id:'ve_501',key:'k501',seq:summary.through+1,
    body:{revision:3,steps:steps.map(s=>s.id==='nightly'?{...s,title:'Review the Nightly'}:s)}}
  const changed={...summary,entries:entries.length+1,through:updated.seq}
  fixture({voyages:[changed],entries:[...entries,updated],
    brief:{...brief,voyage:changed,plan:{entry:updated.id,...updated.body}}})
  const send=()=>handlers['crew-act'](sender,{action:'send',role:name,conversation:1,workKey:v.workKey,text:'Stale draft'})
  assert.deepEqual(await send(),{refused:'work'})
  assert.equal(read().journal.revision,3)
  assert.ok(read().journal.workKey && read().journal.workKey!==scope.workKey)
  assert.equal(calls,before)
  nextHost.close()
  const another=row('different',0)
  fixture({voyages:[summary,another],briefs:{different:briefOf(another,[])}})
  await port.refresh()
  const lastHost=await serve({})
  const count=calls
  const switching=journalHandlers['journal-choose'](sender,'different')
  assert.equal(handlers['crew-read'](sender).state,'unavailable')
  assert.equal(await send(),false)
  assert.equal(await switching,true)
  assert.equal(calls,count)
  lastHost.close()
  fixture()
})

test('a Voyage message pins the reviewed assignment and refuses stale or offline work',async()=>{
  fixture(); mode('')
  const {port,read}=await opened()
  const key=read().journal.workKey
  assert.match(key,/^[a-f0-9]{64}$/)
  const snapshot=read().journal
  const keys=snapshot.steps.map(s=>s.messageKey)
  assert.equal(new Set([key,...keys]).size,keys.length+1)
  for(const [i,step] of snapshot.steps.entries()){
    assert.match(keys[i],/^[a-f0-9]{64}$/)
    assert.ok(stepHTML(snapshot,step.id).includes('data-work-key="'+keys[i]+'"'))
    assert.ok((await port.pinMessage(keys[i]))())
  }
  const current=await port.pinMessage(key)
  assert.equal(current(),true)
  fixture({brief:{...brief,voyage:{...summary,entries:summary.entries+1,through:summary.through+1}}})
  assert.equal(await port.pinMessage(key),undefined)
  assert.equal(current(),false)
  fixture()
  await port.refresh()
  assert.equal(current(),true)
  const replacement={...d1,id:'ve_456',seq:summary.through+1}
  const changed={...summary,through:replacement.seq,entries:entries.length+1}
  fixture({voyages:[changed],entries:[...entries,replacement],
    brief:{...brief,voyage:changed,assignments:[{...brief.assignments[0],entry:replacement.id,last_kind:'assignment'},
      ...brief.assignments]}})
  assert.equal(await port.pinMessage(key),undefined)
  assert.equal(current(),false)
  assert.equal(await port.pinMessage(keys[1]),undefined)
  assert.notEqual(read().journal.steps[1].messageKey,keys[1])
  const next=read().journal.workKey
  assert.ok(next && next!==key)
  assert.equal(read().journal.steps[1].assignment.entry,replacement.id)
  assert.equal((await port.pinMessage(next))(),true)
  mode('down')
  assert.equal(await port.pinMessage(next),undefined)
  mode(''); fixture()
})

test('Voyage file evidence tracks supporting logs and retires old receipts when the check changes', async () => {
  const log = join(repo,'saved-check.log')
  fs.writeFileSync(log,'pass',{flag:'wx'})
  const evidence = {kind:'file',id:log,sha256:sha('pass')}
  const report = {...d1back,refs:r1back.refs.slice(0,2)}
  const check = {...d1check,refs:[evidence,report.refs[0]]}
  const load = c => fixture({entries:entries.map(x=>x===d1back?report:x===d1check?c:x)})
  load(check); mode('')
  const {port,read,handlers,changes}=await opened()
  const page=()=>{
    const v=read().journal
    return journalHTML({...v,steps:[v.steps[1]]})
  }
  const ticket=read().journal.steps[1].assignment.files.ticket
  const again=()=>handlers['journal-recheck']({},ticket)
  try {
    assert.match(page(),/1 check passed · 1 file without a linked check/)
    assert.match(page(),/Assigned to .*Desktop implementer/)
    assert.ok(await again())
    assert.match(page(),/Recheck 1 · 1 of 2 submitted files/)
    fs.writeFileSync(log,'altered')
    await port.refresh()
    assert.doesNotMatch(page(),/Recheck 1|1 check passed/)
    assert.match(page(),/1 check needs fresh evidence/)
    assert.match(page(),/Changed since recorded · <code>saved-check.log<\/code>/)
    assert.ok(await again())
    const changesBefore=changes.length
    fs.writeFileSync(log,'altered again')
    await port.refresh()
    assert.doesNotMatch(page(),/Recheck 1/)
    assert.ok(changes.length > changesBefore)
    assert.ok(await again())
    load({...check,id:'ve_987'})
    assert.equal(await again(),false)
    assert.doesNotMatch(page(),/Recheck 1/)
    assert.doesNotMatch(journalHTML({...read().journal,lost:'unavailable'}),/data-work-proof/)
  } finally {fs.unlinkSync(log);fixture()}
})

test('ordinary journals cannot enable a rehearsal runner from a supplied recipe',async()=>{
  let consulted=false
  await assert.rejects(journal.open({buildPlan:{journal:binding()}},()=>{},()=>{},
    {suites:{history(){consulted=true}}}))
  assert.equal(consulted,false)
})

test('multi-file review distinguishes a different failure on rerun and hides all files when reassigned',async ()=>{
  reviewFixture(d1)
  mode('')
  const {port,handlers}=await opened()
  try {
    const sender={}
    const pin=port.pinAssignment('d1',d1.id,d1.body.holder.role)
    const group=['policy.cjs','status.cjs'].map((relative,i)=>({
      relative,copy:'saved',oldText:'a',newText:'b',check:i?'failed':'passed'
    }))
    pin.present(sender,group,undefined,async()=>({check:'failed',
      files:group.map((file,i)=>({...file,check:i?'passed':'failed'}))}))
    pin.release()
    const snapshot=()=>handlers['operator-read'](sender).journal
    const render=()=>stepHTML(snapshot(),'d1')
    assert.match(render(),/2 files · Local copy/)
    const result={before:'1000000',after:'1111110'}
    const comparison=prior=>stepHTML({...snapshot(),localChange:{...snapshot().localChange,
      runs:['passed','passed'],behavior:result,experiments:[prior,result]}},'d1')
    const moved=comparison({...result,after:'1111101'})
    assert.match(moved,/New assignment has its own ID · Failed in run 1, passed in run 2/)
    assert.match(moved,/Review label reflects access · Passed in run 1, failed in run 2/)
    const repeated=stepHTML({...snapshot(),localChange:{...snapshot().localChange,
      runs:Array(4).fill('passed'),behavior:result,experiments:[{...result,after:'1111111'},'skipped',result,result]}},'d1')
    assert.match(repeated,/Inconsistent results.*Passed in run 1, failed in run 4/s)
    assert.doesNotMatch(repeated,/Both checks matched/)
    const pass={...result,after:'1111111'}
    const summary=(check,experiments)=>journalHTML({...snapshot(),localChange:{...snapshot().localChange,
      check,runs:experiments.map(()=>'passed'),behavior:check==='not-run'?'skipped':experiments.at(-1),experiments}})
    assert.match(summary('not-run',[pass,result]),/Inconsistent results.*Saved · 1 requirement failed/)
    assert.match(summary('passed',[pass,result,pass]),/Inconsistent results.*Latest · 7 of 7 passed/)
    assert.match(summary('not-run',[result]),/Saved · 1 requirement failed/)
    assert.doesNotMatch(summary('passed',[pass,pass]),/Inconsistent results/)
    const perFile=stepHTML({...snapshot(),localChange:{...snapshot().localChange,
      runs:['failed','failed'],fileRuns:[['passed','failed'],['failed','passed']]}},'d1')
    assert.match(perFile,/policy.cjs · Passed in run 1, failed in run 2/)
    assert.match(perFile,/status.cjs · Failed in run 1, passed in run 2/)
    assert.match(comparison(null),/No complete comparison available/)
    assert.match(comparison(result),/Both checks matched/)
    assert.match(comparison(result),/data-example.*data-recheck.*data-file-set/s)
    assert.match(render(),/status.cjs · Syntax failed/)
    assert.equal(handlers['operator-read']({}).journal.localChange,undefined)
    const ticket=snapshot().localChange.ticket
    assert.equal(await handlers['journal-recheck'](sender,ticket),true)
    assert.match(render(),/policy.cjs · Syntax failed/)
    assert.match(render(),/status.cjs · Syntax passed/)
    assert.match(render(),/File results changed/)
    assert.equal(await handlers['journal-recheck'](sender,ticket),false)
    reviewFixture(e('assignment',d1.body))
    await port.refresh()
    assert.equal(snapshot().localChange,undefined)
  } finally {await port.close()}
})

test('equal suite scores surface changed cases first and escape test titles',async()=>{
  fixture({entries}); mode('')
  const {read,port}=await opened()
  try {
    const view=structuredClone(read().journal)
    const files=view.steps.find(s=>s.id==='r1').assignment.files
    const suite={name:'Example',passed:2,failed:1}
    files.suites={original:[{...suite,outcomes:'110'}],latest:[{...suite,outcomes:'101'}],
      labels:[['unchanged','<img src=x>','fixed']],runs:1,recorded:1}
    const page=()=>stepHTML(view,'r1')
    assert.match(page(),/1 newly failing · 1 now passing/)
    assert.match(page(),/2 of 3 passed · 2 changed.*&lt;img src=x&gt;.*Pass → Fail.*fixed.*Fail → Pass.*unchanged/s)
    assert.doesNotMatch(page(),/<img src=x>|Same results/)
    assert.doesNotMatch(page(),/563da5b|data-replay-inputs/)
    assert.match(page(),/Original run · 2 of 3 passed/)
    files.suites.inputs={candidate:'abcd1234',runtime:'v24',timezone:'UTC',locale:'C',
      commands:['node <script>'],binary:'binary',archiveHash:'archive',runner:'runner'}
    assert.match(page(),/Tests on revision abcd123.*What will run.*node &lt;script&gt;/s)
    assert.doesNotMatch(page(),/<script>/)
    const file={added:2,deleted:1,lines:[]}
    files.suites.changes={from:'aaa',to:'bbb',files:[
      {...file,path:'tested.js',suite:0},{...file,path:'<native>.rs',suite:-1}]}
    const exclusions=page().match(/<details data-outside[^>]*>(.*?)<\/details>/s)[1]
    assert.match(exclusions,/1 file outside this replay.*&lt;native&gt;.rs/)
    assert.doesNotMatch(exclusions,/tested.js|<native>/)
    files.suites.changes.files.pop()
    assert.doesNotMatch(page(),/data-outside/)
    files.suites.state='cancelled'
    assert.match(page(),/Cancelled.*Last completed run.*1 newly failing/s)
    Object.assign(files.suites,{runs:3,recorded:1,outcomes:[['100'],['111'],['110']],latest:files.suites.original})
    assert.match(page(),/1 of 2 earlier runs failed.*Run 2 · Local.*All passed.*Run 1 · Engine record.*Example · &lt;img src=x&gt;/s)
    assert.doesNotMatch(page(),/<img src=x>/)
    files.suites.state='missing'
    assert.doesNotMatch(page(),/data-case-results|&lt;img src=x&gt;|data-replay-inputs/)
  } finally {await port.close()}
})

test('long descriptions in earlier assignments still open',async()=>{
  const step='a'.repeat(191)
  fixture({entries:[...entries,e('assignment',{step,holder:{role:'engineer'}})]})
  mode('')
  const {read}=await opened()
  assert.ok(read().journal.earlier.some(x=>x.title===step))
})

test('historical overviews and past rail rows apply the same privacy filtering before IPC', async () => {
  const title = 'Past --password "long private phrase"'
  const closed = {...summary, title, status:'done'}
  const updated = entries.map(x => x === r1check ? {...x,body:{...x.body,command:'Bearer xy'},
    refs:[{kind:'request',id:'req_1'},{kind:'receipt',id:'rc_1'},{kind:'url',id:'https://example.org/a?credential=private'}]} :
    x === r1accept ? {...x,body:{...x.body,judgment:title}} : x)
  fixture({voyages:[closed],brief:{...brief,voyage:closed,handoff:{...brief.handoff,next:title}},entries:updated})
  mode('')
  const {read} = await opened()
  const {journal:v}=read()
  assert.equal(v.state,'ready')
  assert.doesNotMatch(JSON.stringify(v),/private phrase|credential=private|Bearer xy/)
  assert.match(v.voyage.title,/hidden/)
  assert.match(v.voyages[0].title,/hidden/)
  assert.deepEqual(v.steps[0].assignment.checks[0].refs.map(r=>r.kind),['request','receipt','url'])
  assert.equal(v.steps[0].assignment.checks[0].refs[2].id,'https://example.org/a')
})

test('a historical title is redacted independently of the exact Voyage selection key',async()=>{
  const slug = 'sk-rehearsal'
  const closed = {...summary, voyage:slug, title:'Bearer xy', status:'done'}
  fixture({voyages:[summary,closed], briefs:{[slug]:{...brief,voyage:closed}}})
  mode('')
  const {read,handlers} = await opened()
  const row=read().journal.voyages[1]
  assert.equal(row.slug,slug)
  assert.doesNotMatch(row.title,/Bearer xy/)
  assert.equal(await handlers['journal-choose'](null,row.slug),true)
  assert.equal(read().journal.voyage.slug,slug)
})

test('the status stage pins the Ship, never returns a raw roster or reads with credentials', async () => {
  const row = { name:'first-mate',ship:'example',role:{kind:'role',id:'cr_1',title:'private-title'},claims:[] }
  mode('')
  fixture({roster:[row]})
  const sender = { isDestroyed:() => false }
  const plain = await opened()
  assert.equal(plain.handlers['journal-roster'], undefined)
  assert.throws(()=>journal.validate(binding({statusShip:'../x'})))
  assert.throws(()=>journal.validate(binding({statusShip:'example',state:home})))
  const {handlers}=await opened({statusShip:'example'})
  const check = handlers['journal-roster'], before = calls().length
  assert.equal(await check(sender, {ship:'elsewhere'}),null)
  assert.equal(await check({isDestroyed:()=>true}),null)
  assert.equal(calls().length,before)
  const pending=check(sender)
  assert.equal(await check(sender),null)
  const result=await pending
  assert.deepEqual(result?.roles.map(r=>r.state),['unbound','missing'])
  assert.doesNotMatch(JSON.stringify(result),/private-title|cr_1|example/)
  const reads=calls().slice(before)
  assert.deepEqual(reads.map(r=>r.argv[4]).sort(),['catalogue.list','crew.roles'])
  for (const {argv,env} of reads) {
    assert.deepEqual(argv.slice(0,4),['--json','--caller','app:observer','call'])
    assert.deepEqual(JSON.parse(argv.at(-1)),argv[4]==='crew.roles'?{scope:{ship:'example'}}:{})
    assert.deepEqual(env.filter(k => k !== '__CF_USER_TEXT_ENCODING'),['MARLOTTE_FLEET_HOME','PATH'])
  }
  fixture({roster:[{...row,ship:'elsewhere'}]})
  assert.equal(await check(sender),null)
  mode('imposter')
  assert.equal(await check(sender),null)
  mode('')
})

test('a bounded brief permits conversation only after exact reconciliation with all journal pages', async()=>{
  mode('')
  const label='⚓'+'📘'.repeat(78)
  const long={...d1,body:{...d1.body,step:label+' finish the migration'}}
  const full=entries.map(x=>x===d1?long:x)
  const shortened={...brief,plan:{...brief.plan,steps:steps.slice(0,2)},
    assignments:[{...brief.assignments[0],step:label+'…'}],
    omitted:{...brief.omitted,steps:1,handbacks:1}}
  fixture({brief:shortened,entries:full})
  const {port,read}=await opened()
  try {
    const v=read().journal
    assert.equal(v.reconciled,true)
    assert.equal(v.omitted,2)
    assert.equal(v.steps.length,3)
    assert.equal(v.earlier[0].assignment.entry,d1.id)
    assert.ok((await port.pinMessage(v.workKey))())
    assert.match(journalHTML(v),/data-voyage-contact/)
    assert.doesNotMatch(journalHTML(v),/data-file-suite|data-local-change/)
    for (const patch of [
      {omitted:{...shortened.omitted,handbacks:2}},
      {omitted:{...shortened.omitted,decisions:1}},
      {assignments:[{...shortened.assignments[0],step:label+'?'}]},
      {assignments:[{...shortened.assignments[0],entry:r1.id}]},
      {plan:{...shortened.plan,steps:[steps[1],steps[0]]}},
      {handbacks:[{...shortened.handbacks[0],assignment:r1.id}]},
      {decisions:[...brief.decisions].reverse()}
    ]) {
      fixture({brief:{...shortened,...patch},entries:full})
      await port.refresh()
      assert.equal(read().journal.workKey,undefined)
      assert.equal(await port.pinMessage(v.workKey),undefined)
      assert.doesNotMatch(journalHTML(read().journal),/data-voyage-contact/)
    }
    fixture({brief:shortened,entries:full.slice(1)})
    await port.refresh()
    assert.equal(read().journal.workKey,undefined)
  } finally {fixture()}
})

test('a plan entry replacement at the same revision retires both conversation pins', async()=>{
  mode('')
  const compact={...brief,plan:{...brief.plan,steps:steps.slice(0,2)},omitted:{...brief.omitted,steps:1,handbacks:1}}
  fixture({brief:compact})
  const {port,read}=await opened()
  try {
    const before=read().journal
    const work=await port.pinMessage(before.workKey)
    const step=await port.pinMessage(before.steps[1].messageKey)
    assert.ok(work() && step())
    const changed=steps.map(s=>s.id==='d1'?{...s,outcome:'An entirely new goal'}:s)
    const next={...plan,id:'ve_789',seq:summary.through+1,body:{...plan.body,steps:changed}}
    const state={...summary,entries:entries.length+1,through:next.seq}
    fixture({voyages:[state],entries:[...entries,next],brief:{...compact,voyage:state,
      plan:{...compact.plan,entry:next.id,steps:changed.slice(0,2)}}})
    await port.refresh()
    const after=read().journal
    assert.equal(after.revision,before.revision)
    assert.equal(after.reconciled,true)
    assert.ok(after.workKey && after.workKey!==before.workKey)
    assert.ok(after.steps[1].messageKey && after.steps[1].messageKey!==before.steps[1].messageKey)
    assert.equal(work(),false)
    assert.equal(step(),false)
    assert.equal(await port.pinMessage(before.workKey),undefined)
  } finally {fixture()}
})

test('a selected crew exchange stays in one window and a late result cannot restore it',async()=>{
  fixture(); mode('')
  const {fakeThreadEngine}=require('./fakes/thread-engine.cjs')
  const {crewRequest}=require('../crew-request.cjs')
  const engine=fakeThreadEngine()
  const role={name:'first-mate',id:engine.role('first-mate')}, peer=engine.role('engineer')
  const owner=engine.bind(role.id), engineer=engine.bind(peer)
  const scope={ship:'marlotte',voyage:summary.voyage}
  const thread=engine.open(scope,[role.id,peer])
  const {message:request}=(await engine.as(owner.binding).post(thread,'Please check',{kind:'request'})).result
  await engine.as(engineer.binding).post(thread,'Checked',{reply_to:request})
  const result=await crewRequest({...scope,...owner,peer,role,engineer,thread,request,transport:engine.transportFor(owner.binding)})
  const sender={}, other={}, controller=new AbortController()
  let fetchResult=async()=>structuredClone(result)
  const source={...scope,read:signal=>fetchResult(signal)}
  const cfg={voyage:scope.voyage}
  await assert.rejects(opened({...cfg,crew:{ship:'other'}},source))
  await assert.rejects(opened({...cfg,statusShip:scope.ship},source))
  await assert.rejects(opened({...cfg,visuals:true},source))
  await assert.rejects(opened({voyage:'other'},source))
  const {port,handlers,read}=await opened(cfg,source)
  const options={key:read().journal.workKey,signal:controller.signal}
  await assert.rejects((await opened(cfg)).port.showConversation(sender,options))
  await assert.rejects(port.showConversation(sender,options))
  fetchResult=async()=>result
  source.ship='other'
  source.read=()=>assert.fail('replaced reader')
  const review=who=>handlers['operator-read'](who).journal.crewReview
  await assert.rejects(port.showConversation(sender,{...options,read:async()=>structuredClone(result)}))
  await assert.rejects(port.showConversation(sender,{...options,ship:'different'}))
  await assert.rejects(port.showConversation(sender,{...options,voyage:'other'}))
  result.question='Unverified replacement'
  assert.ok(await port.showConversation(sender,options))
  const selection=review(sender).selection
  assert.ok(selection)
  assert.equal(review(sender).question,'Please check')
  assert.equal(review(other),undefined)
  assert.equal(review(),undefined)
  review(sender).replies.length=0
  assert.equal(review(sender).replies[0].text,'Checked')
  assert.equal(await port.refreshConversation(other),false)
  const wake=Promise.withResolvers(), gate=Promise.withResolvers()
  let calls=0
  fetchResult=async()=>{
    if (++calls===1) { wake.resolve();return gate.promise }
    return crewRequest({...scope,...owner,peer,role,engineer,thread,request,transport:engine.transportFor(owner.binding)})
  }
  const first=port.refreshConversation(sender)
  await wake.promise
  await engine.as(engineer.binding).post(thread,'Second check',{reply_to:request})
  const more=[port.refreshConversation(sender),port.refreshConversation(sender)]
  assert.equal(review(sender).replies.length,1)
  gate.resolve(result)
  assert.deepEqual(await Promise.all([first,...more]),[true,true,true])
  assert.equal(calls,2)
  assert.equal(review(sender).selection,selection)
  assert.deepEqual(review(sender).replies.map(r=>r.text),['Checked','Second check'])
  assert.equal(review(other),undefined)
  fetchResult=async()=>result
  await assert.rejects(port.refreshConversation(sender))
  assert.equal(review(sender),undefined)
  assert.ok(await port.showConversation(sender,options))
  assert.notEqual(review(sender).selection,selection)
  controller.abort()
  assert.equal(review(sender),undefined)
  const pending=Promise.withResolvers(), started=Promise.withResolvers()
  fetchResult=signal=>{started.resolve(signal);return pending.promise}
  const late=port.showConversation(sender,{...options,signal:new AbortController().signal})
  const reading=await started.promise
  port.dismiss()
  assert.ok(reading.aborted)
  pending.resolve(result)
  assert.equal(await late,false)
  assert.equal(review(sender),undefined)
})

test('plan dependencies require a matching current plan and unambiguous graph',async()=>{
  mode('')
  const held = {...steps[2],status:'held',needs:['d1']}
  const graph = [...steps.slice(0,2),held]
  async function check(rows,expected) {
    fixture({entries:entries.map(x=>x===plan?{...plan,body:{...plan.body,steps:rows}}:x),
      brief:{...brief,plan:{...brief.plan,steps:graph}}})
    const {port,read}=await opened()
    try {
      const v=read().journal
      assert.equal(v.state,'ready')
      assert.deepEqual(v.steps[2].requires,expected)
      assert.equal(v.steps[1].requires,undefined)
    } finally { port.close() }
  }
  await check(graph,['d1'])
  await check([steps[0],steps[1],{...held,needs:['missing']}])
  await check([steps[0],{...steps[1],needs:['nightly']},held])
  await check([steps[0],{...steps[1],status:'done'},held])
})

test('a handback\'s pictures are listed with it and open by ticket through the journal', async () => {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d', 'hex'), Buffer.from('IHDR'), Buffer.alloc(32)])
  fs.writeFileSync(join(repo, 'after.png'), png)
  const shown = { ...d1back, refs: [{ kind: 'file', id: join(repo, 'after.png'), sha256: sha(png) },
    { kind: 'file', id: join(base, 'outside.png'), sha256: sha(png) }] }
  fixture({ entries: entries.map(x => x.id === d1back.id ? shown : x) }); mode('')
  const { port, read, handlers } = await opened()
  const { journal: v } = read()
  const { media } = v.steps.find(x => x.id === 'd1').assignment.handback
  assert.deepEqual(media.map(m => [m.name, m.kind, m.state]), [['after.png', 'image', 'ready'], ['outside.png', 'image', 'refused']])
  assert.equal('media' in v.steps.find(x => x.id === 'r1').assignment.handback, false, 'None where none is named')
  const load = ticket => handlers['journal-visual'](null, ticket)
  assert.deepEqual(load(media[0].ticket), { state: 'ready', kind: 'image', src: 'data:image/png;base64,' + png.toString('base64') })
  assert.equal(load(media[1].ticket).state, 'refused')
  assert.equal(load('another'), null, 'Packaged evidence is not enrolled here')
  mode('down')
  await port.refresh()
  assert.equal(load(media[0].ticket).state, 'unavailable', 'Nothing opens from a record that can\'t be read now')
  fixture(); mode('')
})
