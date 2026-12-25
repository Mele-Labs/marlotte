'use strict'
// A Voyage's journal as the Engine keeps it, and the crew's conversations as stand-ins that keep only what the real ones
// do (tests/own-session.cjs has those), for the tests of handing steps over and of putting accepted work into the project.
const { after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const { today } = require('../../attention.cjs'), { SHUT } = require('../../landing.cjs')
const { open } = require('../../handover.cjs')
const { QUESTION } = require('../../plan-approval.cjs')
const { log } = require('../../merge.cjs')
const { keep, refTo } = require('../../work.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'handover-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
const MATE = 'agent:first-mate@marlotte', ENGINEER = 'agent:engineer@marlotte', OWNER = 'person:owner'
const ONE = { id: 's1', title: 'Send the reminder', outcome: 'It arrives.', role: 'engineer' }, TWO = { id: 's2', title: 'Add snooze', outcome: 'It snoozes.', role: 'engineer' }
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(go => setImmediate(go)) }
let n = 0

// One Voyage with its journal, and the crew. `mark` changes one step as `caller` would.
function world({ steps = [ONE], project } = {}) {
  const w = { skip: 0, presses: 0, now: () => Date.now() + w.skip, unread: new Set(), assigned: [], answers: 'ok', assigns: 0, all: { tides: [] }, crew: {}, gone: new Set(), going: {}, ins: {}, outs: new Set(), theres: new Map(), slugs: new Map(), reads: 0, folder: fs.mkdtempSync(join(base, 'kept-')) }
  const put = (slug, caller, kind, body, more) => {
    const all = w.all[slug], x = { id: 've_' + ++n, seq: all.length + 1, voyage: slug, kind, caller, body, recorded_at: new Date(w.now()).toISOString(), ...more }
    w.all[slug] = [...all, x]
    return x
  }
  const planOf = slug => w.all[slug].findLast(x => x.kind === 'plan')
  Object.assign(w, { put, planOf,
    plan(steps, caller = MATE, slug = 'tides', refs) { const was = planOf(slug); return put(slug, caller, 'plan', { revision: (was?.body.revision ?? 0) + 1, steps: steps.map(s => ({ status: 'waiting', ...s })) }, { ...(was ? { supersedes: was.id } : {}), ...(refs ? { refs } : {}) }) },
    // `old` is one pressed before the app started anyone by itself.
    approve(slug = 'tides', old) {
      const asked = put(slug, MATE, 'decision', { question: QUESTION.question, options: QUESTION.choices.map(c => c.choice), status: 'requested', waiting_on: 'owner' }, { refs: [{ kind: 'url', id: planOf(slug).id }] })
      const said = put(slug, OWNER, 'decision', { question: QUESTION.question, status: 'resolved', resolution: 'Approve' }, { supersedes: asked.id, refs: asked.refs, mine: true, key: 'press-' + ++n })
      if (!old) w.going[said.key] = [{ step: null, at: new Date(w.now()).toISOString(), n: ++w.presses }]
    },
    mark(id, status, caller = ENGINEER, slug = 'tides', why) {
      return w.plan(planOf(slug).body.steps.map(s => s.id === id ? { ...s, status } : s), caller, slug, [...(planOf(slug).refs ?? []).filter(r => !r.id.startsWith('marlotte:hold/')), ...(why ? [{ kind: 'url', id: `marlotte:hold/${id}/${encodeURIComponent(why)}` }] : [])])
    },
    report(id = 's1', slug = 'tides', refs) { const work = w.all[slug].findLast(x => x.kind === 'assignment' && x.body.step === id); return put(slug, ENGINEER, 'handback', { assignment: work.id, outcome: 'It arrived.' }, refs ? { refs } : {}) },
    // What a real Engineer records of a step it does: that it is running, which stays so, and the result. It ends its turn after that.
    does(id = 's1', refs) { if (planOf('tides').body.steps.find(s => s.id === id).status !== 'running') w.mark(id, 'running'); w.report(id, 'tides', refs); w.crew.engineer.state = 'idle' },
    // `old` is one accepted before the app put work into the project.
    accept(id = 's1', slug = 'tides', old) {
      const work = w.all[slug].findLast(x => x.kind === 'assignment' && x.body.step === id), said = put(slug, OWNER, 'acceptance', { assignment: work.id, accepted_by: OWNER, judgment: 'Accepted.' }, { mine: true, key: 'press-' + ++n })
      if (!old) { w.ins[said.key] = [new Date(w.now() + ++n).toISOString()]; w.slugs.set(said.key, slug) }
      return said
    },
    back(reason, slug = 'tides') { const x = w.all[slug].findLast(x => x.kind === 'handback'); return put(slug, OWNER, 'return', { handback: x.id, assignment: x.body.assignment, reason }, { mine: true }) } })
  // A conversation: `how` is where a message stands, by key, and it outlives a restart.
  const member = (name, title) => {
    const c = w.crew[name] = { title, name, how: {}, thread: [], state: 'idle', held: true, takes: 'sent', known: true, again: [], withdrawn: [], by: [] }
    c.api = { title, role: name, thread: () => c.thread, trouble: () => c.trouble, stopped: () => c.stopped, carries: i => i.keys ?? [], waiting: () => c.state === 'waiting', working: () => ['working', 'waiting'].includes(c.state), holds: () => c.held, direct: () => !!c.direct, since: () => c.since,
      delivered: () => c.known ? { ...c.how } : undefined, load() { c.loads = (c.loads ?? 0) + 1 }, told: key => c.thread.find(i => i.keys?.includes(key))?.text,
      current: () => ['working', 'waiting'].includes(c.state) ? c.thread.findLast(i => i.kind === 'you')?.keys ?? [] : [],
      again(key, sender) { assert.equal(sender, name === 'engineer' ? true : undefined); c.again.push(key); return true }, withdraw(key) { c.withdrawn.push(key); delete c.how[key]; return true },
      async write(text, about, [key], sender, from) {
        assert.equal(from, 'Marlotte'); assert.ok(!(key in c.how), 'written twice: ' + key)
        c.by.push(sender); c.thread.push({ kind: 'you', id: 'm' + ++n, text, keys: [key], from, at: new Date(w.now()).toISOString() }); c.how[key] = c.takes
        if (c.takes === 'sent' && c.busy !== false) c.state = 'working'
        return c.takes !== 'refused'
      } }
  }
  member('first-mate', 'First mate'); member('engineer', 'Engineer')
  w.crew['first-mate'].busy = false
  w.start = () => {
    w.h = open({ every: () => Object.entries(w.all).filter(([slug]) => !w.gone.has(slug) && !w.unread.has(slug)).map(([slug, all]) => ({ slug, title: slug === 'tides' ? 'Tide reminders' : slug, all })), closed: slug => w.gone.has(slug) && w.all[slug].length, now: w.now, pressed: x => !!x.mine, saw: () => [], goes: x => w.going[x.key] ?? [], latest: () => w.presses, ins: x => w.ins[x.key]?.at(-1), letIn: (key, slug) => { (w.ins[key] ??= []).push(new Date(w.now() + ++n).toISOString()); w.outs.delete(key); w.theres.delete(key); w.slugs.set(key, slug) },
      outs: x => w.outs.has(x.key), keepOut: key => { w.outs.add(key); w.theres.delete(key) }, there: x => w.theres.get(x.key), sayThere: key => { if (w.full) throw Error('no space left'); w.theres.set(key, new Date(w.now() + ++n).toISOString()); w.outs.delete(key) }, within: () => [...w.slugs], shuts: () => w.shuts ?? [], row: slug => w.all[slug] && { slug, title: slug === 'tides' ? 'Tide reminders' : slug, status: w.gone.has(slug) ? 'done' : 'open', through: w.all[slug].length }, read: async slug => { w.reads++; return w.all[slug] }, log: log(w.folder), mayMerge: () => !w.away, go: (key, step, again) => { (w.going[key] ??= []).push({ step, at: new Date(w.now()).toISOString(), n: ++w.presses, ...(again ? { again } : {}) }) }, changed() {}, later: 0 })
    w.h.connect({ names: ['engineer'], member: name => w.crew[name]?.api, project: () => project,
      async assign({ voyage, step, role, key }) { w.assigns++; if (w.answers !== 'ok') return w.answers; if (!w.assigned.includes(key)) { w.assigned.push(key); put(voyage, MATE, 'assignment', { step, holder: { role } }) } return 'ok' } })
  }
  w.go = async () => { w.h.look(); await settle(); w.h.look(); await settle(); listed(w) }
  w.hand = (id = 's1', slug = 'tides') => w.h.steps(slug, w.planOf(slug).body.steps.map(s => ({ ...s })))?.find(s => s.id === id)
  w.state = (id, slug) => { const s = w.hand(id, slug); return [s.status, s.hand?.state] }
  // Time goes by with nothing else happening, which is what this is about: nobody moves unless someone has it.
  w.wait = async ms => { w.skip += ms; await w.go() }
  w.asks = () => w.h.asking().map(a => [a.kind, a.role, a.title, a.press])
  w.told = name => w.crew[name].thread.filter(i => i.kind === 'you').map(i => i.text.split('\n')[0])
  // The project is looked at beside all this.
  w.until = async t => { for (let i = 0; i < 1500 && !t(); i++) { w.h.look(); await new Promise(go => setTimeout(go, 20)) } assert.ok(t(), 'it never came') }
  w.rest = async (ms = 400) => { const end = Date.now() + ms; while (Date.now() < end) { w.h.look(); await new Promise(go => setTimeout(go, 25)) } w.sound() }
  // Whatever says it waits for an answer of the owner's: what it names is asked of them, at the same moment.
  w.sound = () => {
    listed(w)
    const asked = w.h.asking().map(a => `“${a.title}”`)
    for (const slug of Object.keys(w.all).filter(s => !w.gone.has(s) && w.planOf(s))) for (const s of w.planOf(slug).body.steps) {
      const h = w.hand(s.id, slug)?.hand
      if (h?.state === 'under' && ['asked', 'dropped', 'half'].includes(h.why)) for (const of of h.of) assert.ok(asked.includes(of), `“${s.title}” waits for an answer about ${of}, which isn’t asked`)
    }
  }
  w.plan(steps); w.start()
  return w
}
// Every step that stands still until the owner acts is in the one list of what needs them, with that step's own buttons.
const STILL = ['ready', 'halted', 'stopped', 'not-sent', 'no-start', 'unsure', 'cannot', 'no-mate', 'nobody', 'unheard', 'still', 'apart']
function listed(w) {
  const asking = w.h.asking(), row = slug => ({ slug, title: slug, status: 'open' }), rows = Object.keys(w.all).filter(s => w.planOf(s)).map(row)
  if (!rows.length) return
  const { needs } = today({ journal: () => ({ state: 'ready', voyage: rows[0], voyages: rows, steps: [], decisions: [], asking }) })(), of = slug => needs.filter(n => n.voyage === slug && n.ask)
  assert.equal(new Set(needs.map(n => n.id)).size, needs.length, 'one row for each')
  // A clash is First mate's to settle at first, so its state alone doesn't say that it waits for the owner. Whatever is asked is in the list.
  for (const a of asking) assert.ok(of(a.voyage).some(n => n.ask.kind === a.kind && n.ask.step === a.step), `what is asked about “${a.title}” (${a.kind}) isn’t in the list`)
  for (const { slug } of rows.filter(r => !w.gone.has(r.slug))) for (const s of w.planOf(slug).body.steps) {
    const h = w.hand(s.id, slug)?.hand
    if (!STILL.includes(h?.state)) continue
    // Start on one lets those after it start, and one Try again is for all that a shut project keeps out. So one row stands for them.
    const mine = of(slug).find(n => n.ask.step === s.id) ?? (h.state === 'ready' ? of(slug).find(n => n.ask.kind === 'ready') : SHUT.includes(h.why) ? of(slug).find(n => n.ask.apart?.why === h.why) : undefined)
    assert.ok(mine, `“${s.title}” waits for the owner (${h.state} ${h.why ?? ''}) and isn’t in the list`)
    if (mine.ask.step !== s.id) continue
    assert.deepEqual([mine.count, mine.ask.apart?.leave, mine.ask.apart?.command], [undefined, h.leave, h.command], s.title)
    if (h.start ?? h.bring) assert.equal(mine.ask.on, h.start ?? h.bring, s.title)
  }
}
const repo = name => {
  const project = join(base, name), copy = join(project, '.claude/worktrees/engineer-1')
  fs.mkdirSync(project); fs.writeFileSync(join(project, 'a.txt'), 'one\n')
  git(project, 'init', '-q', '-b', 'main'); git(project, 'add', '.'); git(project, 'commit', '-qm', 'Start'); git(project, 'worktree', 'add', '-q', '-b', 'engineer-1', copy)
  return { project, copy, make: file => { fs.writeFileSync(join(copy, file), file + '\n'); git(copy, 'add', '.'); git(copy, 'commit', '-qm', file) } }
}
const until = async test => { for (let i = 0; i < 1500 && !test(); i++) await new Promise(go => setTimeout(go, 20)); assert.ok(test()) }

// One step whose result is kept and marked done, for the owner to accept. `more` changes the crew's copy before `first` is made.
async function ready_(name, steps, more = () => {}, first = 'b.txt') {
  const r = repo(name), w = world({ project: r.project, ...(steps ? { steps } : {}) }), put = file => fs.existsSync(join(r.project, file))
  w.approve(); await w.go(); await w.until(() => w.told('engineer').length); more(r.copy); r.make(first)
  const sha = await keep(r.copy, r.project)
  w.does('s1', [refTo(sha)])
  const row = () => w.h.asking().find(a => a.kind === 'apart'), dirty = () => fs.writeFileSync(join(r.project, 'a.txt'), 'his\n'), tidy = () => git(r.project, 'checkout', '-q', 'a.txt')
  return { ...r, w, sha, put, row, dirty, tidy, merges: () => git(r.project, 'rev-list', '--first-parent', '--merges', '--count', 'HEAD') }
}

module.exports = { world, ready_, repo, until, settle, git, base, MATE, ENGINEER, OWNER, ONE, TWO }
