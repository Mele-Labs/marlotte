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
const { journalHTML, journalStatus, journalRow, when, clock, stepHTML, sittingHTML } = require(join(out, 'components/journal.js'))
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
if (op === 'voyage.list') result = { voyages: data.voyages }
else if (op === 'voyage.brief') result = data.brief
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
const r1back = e('handback', { assignment: r1.id, outcome: 'Journal recorded through marlotte call.', commits: ['b1407f4'], claims: ['Four ops'] },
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
const d1back = e('handback', { assignment: d1.id, outcome: 'View drafted.', commits: [], claims: [] }, { level: 'external', caller: 'agent:desktop-implementer' })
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

async function opened(extra) {
  const handlers = {}
  const changes = []
  const port = await journal.open({ buildPlan: { journal: binding(extra) } },
    (name, fn) => { handlers[name] = fn }, name => changes.push(name), { poll: 3600e3 })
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
  assert.match(html, /<h1 id="journal-title">Build Marlotte<\/h1>/)
  // The brief shortens text; the entry it names is shown whole. The oldest open decision is
  // answered inline, though the handback waiting beside it is older.
  assert.match(html, /Needs you<\/span><kbd data-keycap aria-hidden="true">⌘⇧D<\/kbd><\/h2>\s*<article data-decision="ve_\d+">\s*<div><strong id="q-ve_\d+">Publish a Nightly tonight\?<\/strong>/s)
  const sitting = sittingHTML(v)
  assert.match(sitting, /<h2 id="q-ve_\d+" tabindex="-1">Publish a Nightly tonight\?<\/h2>.*<li>Yes<\/li><li>Wait for review <span data-recommended>Recommended<\/span><\/li>/s)
  assert.match(html, /Other open decisions<\/h2>.*Which shape.*Waiting on Architecture Principal/s)
  // Handbacks came from the implementers and one from outside, so no one reporter is named for the page.
  assert.match(text(html), /journey-note">Read only · Last recorded/)
  assert.doesNotMatch(text(html), /journey-note">[^<]*Reported by/)
  assert.match(html, /data-step="r1".*data-source>Assignment reported by First mate</s)
  assert.match(text(sitting), /Publish a Nightly tonight\?.*data-source>Reported by First mate · Asked \d/s)
  // The recorder is named when it is not the verifier.
  assert.match(text(html), /data-step="r1".*Engine implementer · Claude<\/p>/s)
  assert.match(text(html), /data-verification>Verified by Architecture reviewer at b1407f4c0ffee · reported by First mate · Accepted by First mate</)
  assert.match(html, /<code data-short title="b1407f4c0ffee">b1407f4c0ffee<\/code>/)
  assert.match(html, /data-step="r1"(?:(?!<article).)*<span class="phase">Done<\/span>/s)
  const r1html = stepHTML(v, 'r1'), d1html = stepHTML(v, 'd1')
  assert.match(r1html, /<code title="[^"]*\/repo\/same.rs">same.rs<\/code>&nbsp;· <span data-hash="matches">Matches the record.*Changed since recorded.*Missing.*outside.log<\/code>&nbsp;· <span data-hash="unchecked">Not checked/s)
  assert.match(r1html, /<li>Commit <code>b1407f4<\/code><\/li>/)
  assert.equal(r1html.match(/Branch <code>engine\/r1-voyage-journal<\/code>/g).length, 1, 'The branch is listed once, in the disclosure')
  assert.doesNotMatch(html, /data-evidence/, 'The overview lists the plan; the evidence is in each step')
  assert.doesNotMatch(html, /data-assignment>[^<]*<code>|as reported/)
  // A check flagged independent by its own holder is not verification.
  assert.match(text(html), /data-step="d1".*Desktop implementer · Codex<\/p>.*data-verification>Awaiting verification<.*In progress/s)
  assert.match(text(d1html), /Desktop implementer \(not(?:&nbsp;|\s)independent\) · Exit 0 · at abc1234 · reported by First mate\s*node --test/)
  // The qualifier wraps as one unit, never as "(not" over "independent)".
  assert.match(d1html, /<span data-check data-meta><span>Desktop implementer \(not&nbsp;independent\) ·<\/span> <span>Exit/)
  assert.match(html, /data-step="nightly"(?:(?!<article).)*data-tone="quiet">Not started</s)
  assert.match(html, /<strong>Next:<\/strong> Review D1 screenshots.*From First mate/s)
  // Read only: the only buttons open a view or choose a decision to read; nothing records.
  for (const page of [html, sitting, r1html, d1html]) assert.doesNotMatch(page, /Passed|Run in Marlotte|Observed|<button(?! type="button" (?:data-open-(?:step|sitting)=|data-choose=|id="sitting-fold"))|<a |No handback recorded|<form/)
  // Every Voyage row carries the same fields; voyage.list has no waiting count to show.
  assert.match(journalStatus(v), /^Last recorded /)
  assert.match(journalRow(v), /<strong>Build Marlotte<\/strong><small id="journal-row-status">Last recorded [^<]+<\/small>/)
  assert.doesNotMatch(journalRow(v), /Open|waiting/)

  // Agents reporting different parts read as the crew, said once.
  const crew = { ...v, steps: v.steps.map(s => s.id !== 'd1' ? s : { ...s, assignment: { ...s.assignment, handback: { ...s.assignment.handback, level: 'recorded' } } }) }
  assert.match(text(journalHTML(crew)), /journey-note">Read only · Reported by the crew · Last recorded/)
  assert.doesNotMatch(journalHTML(crew), /data-source>[^<]*Reported by/)
  // One reporter for every record is named once.
  const one = { ...v, steps: v.steps.map(s => ({ ...s, assignment: undefined })), handoff: undefined }
  assert.match(text(journalHTML(one)), /journey-note">Read only · Reported by First mate · Last recorded/)
  // A row that came another way says so on the row.
  const mixed = { ...crew, steps: crew.steps.map(s => s.id === 'nightly' ? { ...s, level: 'external' } : s) }
  assert.match(text(journalHTML(mixed)), /journey-note">Read only · Last recorded/)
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
  assert.match(reported, /data-step="r1"(?:(?!<article).)*data-tone="quiet">Reported done</s)
  const failed = journalHTML({ ...v, steps: v.steps.map(s => strip(s, { checks: [{ ...s.assignment?.checks[0], exit: 1 }] })) })
  assert.match(text(failed), /Verification failed · Architecture reviewer · reported by First mate/)
  assert.match(failed, /data-step="r1"(?:(?!<article).)*data-tone="quiet">Reported done</s)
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
    assert.match(html, /data-step="r1"(?:(?!<article).)*data-tone="quiet">Reported done</s)
  }
  const states = journalHTML({ ...v, steps: [{ ...v.steps[2], status: 'failed' }, { ...v.steps[2], id: 'h', status: 'held' }] })
  assert.match(states, /data-tone="failure">Failed</)
  assert.match(states, /data-tone="quiet">On hold</)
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

test('an unchanged Voyage costs one read a poll, and a new entry brings the whole record', async t => {
  fixture(); mode('')
  const ops = () => fs.readFileSync(join(home, 'calls.log'), 'utf8').trim().split('\n').map(l => JSON.parse(l).argv[4])
  const wait = ms => new Promise(r => setTimeout(r, ms))
  let read
  const port = await journal.open({ buildPlan: { journal: binding() } }, (n, fn) => { if (n === 'operator-read') read = fn }, () => {}, { poll: 10 })
  // Closed even when an assertion fails, or the 10 ms poll keeps the process alive.
  t.after(() => port.close())
  const start = ops().length
  await wait(600)
  const quiet = ops().slice(start)
  assert(quiet.length >= 3, 'It kept polling')
  assert(quiet.every(op => op === 'voyage.list'), quiet.join())
  // A new entry moves `through`; the next poll reads the whole record, then goes quiet again.
  const moved = { ...summary, through: seq + 1, entries: entries.length + 1 }
  fixture({ voyages: [moved], brief: { ...brief, voyage: moved } })
  const before = ops().length
  await wait(600)
  const after = ops().slice(before)
  assert.equal(after.filter(op => op === 'voyage.brief').length, 1, after.join())
  assert.equal(after.at(-1), 'voyage.list')
  assert.equal(read().journal.voyage.through, seq + 1)
  await port.close()
  // With no quiet interval every poll reads the whole record, so file evidence stays checked.
  fixture()
  const eager = await journal.open({ buildPlan: { journal: binding() } }, () => {}, () => {}, { poll: 10, recheck: 0 })
  t.after(() => eager.close())
  const from = ops().length
  await wait(600)
  await eager.close()
  assert(ops().slice(from).filter(op => op === 'voyage.brief').length >= 2)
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
