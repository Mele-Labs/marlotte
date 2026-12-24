'use strict'
// node --test desktop/tests/handover.cjs. Each approved step given to its crew member once, and what comes of it taken
// back to First mate. The journal is written here as the Engine keeps it, and the crew's conversations are stand-ins
// that keep only what the real ones do (tests/own-session.cjs has those).
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path'), { execFileSync } = require('node:child_process')
const { open } = require('../handover.cjs')
const { QUESTION } = require('../plan-approval.cjs')
const { keep, refTo } = require('../work.cjs')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'handover-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const git = (dir, ...args) => execFileSync('/usr/bin/git', ['-C', dir, '-c', 'user.name=F', '-c', 'user.email=f@example.invalid', '-c', 'commit.gpgsign=false', ...args], { encoding: 'utf8' }).trim()
const MATE = 'agent:first-mate@marlotte', ENGINEER = 'agent:engineer@marlotte', OWNER = 'person:owner'
const ONE = { id: 's1', title: 'Send the reminder', outcome: 'It arrives.', role: 'engineer' }, TWO = { id: 's2', title: 'Add snooze', outcome: 'It snoozes.', role: 'engineer' }
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(go => setImmediate(go)) }
let n = 0

// One Voyage with its journal, and the crew. `mark` changes one step as `caller` would.
function world({ steps = [ONE], project } = {}) {
  const w = { assigned: [], answers: 'ok', assigns: 0, all: { tides: [] }, crew: {}, gone: new Set(), going: {} }
  const put = (slug, caller, kind, body, more) => {
    const all = w.all[slug], x = { id: 've_' + ++n, seq: all.length + 1, voyage: slug, kind, caller, body, recorded_at: new Date().toISOString(), ...more }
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
      if (!old) w.going[said.key] = [null]
    },
    mark(id, status, caller = ENGINEER, slug = 'tides', why) {
      return w.plan(planOf(slug).body.steps.map(s => s.id === id ? { ...s, status } : s), caller, slug, why ? [{ kind: 'url', id: `marlotte:hold/${id}/${encodeURIComponent(why)}` }] : undefined)
    },
    report(id = 's1', slug = 'tides', refs) { const work = w.all[slug].findLast(x => x.kind === 'assignment' && x.body.step === id); return put(slug, ENGINEER, 'handback', { assignment: work.id, outcome: 'It arrived.' }, refs ? { refs } : {}) },
    accept(id = 's1', slug = 'tides') { const work = w.all[slug].findLast(x => x.kind === 'assignment' && x.body.step === id); return put(slug, OWNER, 'acceptance', { assignment: work.id, accepted_by: OWNER, judgment: 'Accepted.' }, { mine: true }) },
    back(reason, slug = 'tides') { return put(slug, OWNER, 'return', { handback: w.all[slug].findLast(x => x.kind === 'handback').id, assignment: w.all[slug].findLast(x => x.kind === 'assignment').id, reason }, { mine: true }) } })
  // A conversation: `how` is where a message stands, by key, and it outlives a restart.
  const member = (name, title) => {
    const c = w.crew[name] = { title, how: {}, thread: [], state: 'idle', held: true, takes: 'sent', known: true, again: [], withdrawn: [], by: [] }
    c.api = { title, thread: () => c.thread, trouble: () => c.trouble, carries: i => i.keys ?? [], waiting: () => c.state === 'waiting', working: () => ['working', 'waiting'].includes(c.state), holds: () => c.held, direct: () => !!c.direct,
      delivered: () => c.known ? { ...c.how } : undefined, load() { c.loads = (c.loads ?? 0) + 1 }, told: key => c.thread.find(i => i.keys?.includes(key))?.text,
      current: () => ['working', 'waiting'].includes(c.state) ? c.thread.findLast(i => i.kind === 'you')?.keys ?? [] : [],
      again(key, sender) { assert.equal(sender, true); c.again.push(key); return true }, withdraw(key) { c.withdrawn.push(key); delete c.how[key]; return true },
      async write(text, about, [key], sender, from) {
        assert.equal(from, 'Marlotte'); assert.ok(!(key in c.how), 'written twice: ' + key)
        c.by.push(sender); c.thread.push({ kind: 'you', id: 'm' + ++n, text, keys: [key] }); c.how[key] = c.takes
        if (c.takes === 'sent' && c.busy !== false) c.state = 'working'
        return c.takes !== 'refused'
      } }
  }
  member('first-mate', 'First mate'); member('engineer', 'Engineer')
  w.crew['first-mate'].busy = false
  w.start = () => {
    w.h = open({ every: () => Object.entries(w.all).filter(([slug]) => !w.gone.has(slug)).map(([slug, all]) => ({ slug, title: slug === 'tides' ? 'Tide reminders' : slug, all })), closed: slug => w.gone.has(slug), pressed: x => !!x.mine, saw: () => [], goes: x => w.going[x.key] ?? [], go: (key, step) => { (w.going[key] ??= []).push(step) }, changed() {}, later: 0 })
    w.h.connect({ names: ['engineer'], member: name => w.crew[name]?.api, project: () => project,
      async assign({ voyage, step, role, key }) { w.assigns++; if (w.answers !== 'ok') return w.answers; if (!w.assigned.includes(key)) { w.assigned.push(key); put(voyage, MATE, 'assignment', { step, holder: { role } }) } return 'ok' } })
  }
  w.go = async () => { w.h.look(); await settle(); w.h.look(); await settle() }
  w.hand = (id = 's1', slug = 'tides') => w.h.steps(slug, w.planOf(slug).body.steps.map(s => ({ ...s })))?.find(s => s.id === id)
  w.state = (id, slug) => { const s = w.hand(id, slug); return [s.status, s.hand?.state] }
  w.told = name => w.crew[name].thread.filter(i => i.kind === 'you').map(i => i.text.split('\n')[0])
  w.plan(steps); w.start()
  return w
}

test('nothing is handed over before the owner’s own Approve, and then the step goes once, as First mate gives it out', async () => {
  const w = world()
  await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned.length, w.state()], [[], 0, ['waiting', undefined]])
  w.approve(); await w.go(); await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned.length, w.crew.engineer.by], [['To do: Send the reminder'], 1, [true]])
  assert.match(w.crew.engineer.thread[0].text, /id tides\nStep: 1, id s1\nDone when: It arrives\./)
  assert.deepEqual(w.state(), ['running', 'working'])
  // The app opens again, and a second window looks too.
  w.start(); await w.go(); w.start(); await w.go()
  assert.deepEqual([w.told('engineer').length, w.assigned.length], [1, 1])
})
test('a plan approved before this waits for Start, which counts for that step and those after it', async () => {
  const THREE = { id: 's3', title: 'Pick a sound', outcome: 'It rings.', role: 'engineer' }
  const w = world({ steps: [ONE, TWO, THREE] })
  w.approve('tides', true); w.mark('s1', 'queued', MATE)
  await w.go(); w.start(); await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned, w.h.asking(), ...['s1', 's2', 's3'].map(id => w.state(id))], [[], [], [], ['waiting', 'ready'], ['waiting', 'ready'], ['waiting', 'ready']])
  const { start } = w.hand('s2').hand
  assert.deepEqual([w.h.start('tides', 've_0 s2'), w.h.start('other', start)], [false, false])
  assert.equal(w.h.start('tides', start), true); await w.go()
  assert.deepEqual([w.told('engineer'), w.state('s1'), w.state('s2'), w.state('s3')], [['To do: Add snooze'], ['waiting', 'ready'], ['running', 'working'], ['queued', 'queued']])
  // On record, so it holds after a restart. A button drawn before that no longer does anything.
  w.start(); await w.go()
  assert.deepEqual([w.h.start('tides', start), w.told('engineer').length], [false, 1])
  // Sent back later, one that hasn't been let go still waits.
  w.mark('s2', 'running'); w.report('s2'); w.crew.engineer.state = 'idle'; await w.go()
  assert.deepEqual([w.told('engineer'), w.state('s1')], [['To do: Add snooze', 'To do: Pick a sound'], ['waiting', 'ready']])
})
test('approved, and the app gone before anyone started: opened again, it goes on', async () => {
  const w = world()
  w.approve(); w.crew.engineer.known = false; await w.go()
  assert.deepEqual(w.told('engineer'), [])
  w.crew.engineer.known = true; w.crew.engineer.held = false; w.start(); await w.go()
  assert.deepEqual([w.told('engineer').length, w.crew.engineer.by, w.state()], [1, [true], ['running', 'working']])
})
test('a Voyage brought from another Engine starts nothing by itself, however it was approved there', async () => {
  // Its entries come, and the record of the owner's presses stays behind.
  for (const proof of [true, false]) {
    const w = world()
    w.approve(); w.going = {}
    if (!proof) w.all.tides = w.all.tides.map(({ mine, ...x }) => x)
    await w.go(); w.start(); await w.go()
    assert.deepEqual([w.told('engineer'), w.assigned, w.hand().hand?.state], [[], [], proof ? 'ready' : undefined])
  }
})
test('an approval this app has no press for hands nothing over', async () => {
  const w = world()
  w.approve(); w.all.tides = w.all.tides.map(({ mine, ...x }) => x)
  await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned.length], [[], 0])
})
test('stopped between the record and the message, it is recorded once and still told', async () => {
  const w = world()
  w.approve()
  w.crew.engineer.known = false; await w.go()
  assert.deepEqual([w.assigned.length, w.crew.engineer.loads > 0], [0, true], 'nothing before it is known what they have')
  w.crew.engineer.known = true
  const write = w.crew.engineer.api.write
  w.crew.engineer.api.write = async () => { throw Error('the app stopped') }
  await w.go()
  assert.equal(w.assigned.length, 1)
  w.crew.engineer.api.write = write
  w.start(); await w.go()
  assert.deepEqual([w.assigned.length, w.told('engineer').length], [1, 1])
})
test('First mate with no hold on its role can’t give it out, and the step says so', async () => {
  const w = world()
  w.approve(); w.answers = 'ended'; await w.go()
  assert.deepEqual([w.told('engineer'), w.state(), w.h.asking().map(a => [a.role, a.kind, a.of])], [[], ['waiting', 'no-mate'], [['first-mate', 'no-mate', 'engineer']]])
  w.answers = 'ok'; await w.go()
  assert.deepEqual([w.told('engineer').length, w.h.asking()], [1, []])
})
test('a role Marlotte can’t start is said on the step, never Queued', async () => {
  const w = world({ steps: [{ ...ONE, role: 'Reviewer' }] })
  w.approve(); w.mark('s1', 'queued', MATE); await w.go()
  assert.deepEqual([w.state(), w.h.asking().map(a => [a.role, a.kind, a.of]), w.assigned], [['waiting', 'cannot'], [['first-mate', 'cannot', 'reviewer']], []])
})
test('one that didn’t go or that nobody can tell of is shown, and never sent as another', async () => {
  for (const how of ['not-sent', 'unsure']) {
    const w = world()
    w.crew.engineer.takes = how
    w.approve(); await w.go(); await w.go(); w.start(); await w.go()
    assert.deepEqual([w.told('engineer').length, w.state(), w.h.asking().map(a => a.kind)], [1, ['waiting', how], [how]])
    assert.equal(w.crew.engineer.again.length, how === 'not-sent' ? 2 : 0, 'the same press again, once each time the app opens')
  }
})
test('one step at a time, over every Voyage, and the next when the first is reported', async () => {
  const w = world({ steps: [ONE, TWO] })
  w.all.other = []; w.plan([{ ...ONE, title: 'Elsewhere' }], MATE, 'other')
  w.approve(); w.approve('other'); await w.go()
  assert.deepEqual([w.told('engineer'), w.state('s2'), w.hand('s2').hand.after, w.state('s1', 'other')], [['To do: Send the reminder'], ['queued', 'queued'], 'Send the reminder', ['queued', 'queued']])
  w.mark('s1', 'running'); w.report(); w.crew.engineer.state = 'idle'; await w.go()
  assert.deepEqual([w.told('engineer'), w.state('s1'), w.state('s2'), w.state('s1', 'other')], [['To do: Send the reminder', 'To do: Add snooze'], ['running', undefined], ['running', 'working'], ['queued', 'queued']])
})
test('a step that needs another waits until that result is accepted, and is told which work it builds on', async () => {
  const w = world({ steps: [ONE, { ...TWO, needs: ['s1'] }] })
  w.approve(); await w.go(); w.report(); w.mark('s1', 'done'); w.crew.engineer.state = 'idle'; await w.go()
  assert.deepEqual([w.told('engineer').length, w.state('s2')], [1, ['waiting', undefined]])
  w.accept(); await w.go()
  assert.deepEqual(w.told('engineer'), ['To do: Send the reminder', 'To do: Add snooze'])
})
test('they stop, fail or hit a limit, and the step says it until they go on', async () => {
  const w = world()
  w.approve(); await w.go(); w.mark('s1', 'running')
  const e = w.crew.engineer
  e.state = 'idle'; e.thread.push({ kind: 'event', event: 'failed', text: 'You’ve hit your limit' }); await w.go()
  assert.deepEqual([w.state(), w.hand().hand.why, w.h.asking().map(a => [a.role, a.kind, a.title])], [['waiting', 'stopped'], 'You’ve hit your limit', [['engineer', 'stopped', 'Send the reminder']]])
  assert.equal(w.told('engineer').length, 1)
  e.thread.push({ kind: 'you', id: 'x', text: 'Carry on' }); e.state = 'working'; await w.go()
  assert.deepEqual([w.state(), w.h.asking()], [['running', 'working'], []])
})
test('talking to them about something else is not work on the step', async () => {
  const w = world()
  w.approve(); await w.go()
  w.crew.engineer.thread.push({ kind: 'you', id: 'x', text: 'What is this?' })
  assert.deepEqual(w.state(), ['waiting', 'stopped'])
})
test('First mate hears a report and a hold once each, and an answer hands the step over again', async () => {
  const w = world()
  w.approve(); await w.go(); w.mark('s1', 'running')
  w.mark('s1', 'held', ENGINEER, 'tides', 'Which phone?'); w.crew.engineer.state = 'idle'; await w.go(); w.start(); await w.go()
  assert.deepEqual([w.told('first-mate'), w.state()], [['Engineer put “Send the reminder” on hold'], ['held', undefined]])
  assert.match(w.crew['first-mate'].thread[0].text, /Which phone\?/)
  w.put('tides', MATE, 'handoff', { from: 'first-mate', next: 'Any phone.' }); w.mark('s1', 'waiting', MATE); await w.go()
  assert.equal(w.told('engineer').length, 2)
  assert.match(w.crew.engineer.thread.at(-1).text, /Any phone\./)
  w.mark('s1', 'running'); w.report(); w.crew.engineer.state = 'idle'; await w.go(); w.start(); await w.go()
  assert.deepEqual(w.told('first-mate').slice(1), ['Engineer reported “Send the reminder”'])
})
test('sent back, it goes to them once with the owner’s words, and starting it again is no other handover', async () => {
  const w = world()
  w.approve(); await w.go(); w.mark('s1', 'running'); w.report(); w.mark('s1', 'done'); w.crew.engineer.state = 'idle'; await w.go()
  w.back('Make it louder.'); await w.go()
  assert.equal(w.told('engineer').length, 2)
  assert.match(w.crew.engineer.thread.at(-1).text, /sent this back to you[\s\S]*Make it louder\./)
  w.mark('s1', 'running'); await w.go(); await w.go()
  assert.deepEqual([w.told('engineer').length, w.assigned.length, w.state()], [2, 1, ['running', 'working']])
})
test('held, reworded, given to someone else, dropped or closed while they work: they are told to stop, once', async () => {
  const cases = { held: w => w.mark('s1', 'held', MATE, 'tides', 'The goal changed.'), reworded: w => w.plan([{ ...ONE, outcome: 'Something else.' }]), other: w => w.plan([{ ...ONE, role: 'first-mate' }]), dropped: w => w.plan([TWO]), closed: w => w.gone.add('tides') }
  for (const [name, change] of Object.entries(cases)) {
    const w = world()
    w.approve(); await w.go(); w.mark('s1', 'running'); await w.go()
    change(w); const { current } = w.crew.engineer.api; w.crew.engineer.api.current = () => [...new Set(w.crew.engineer.thread.flatMap(i => i.keys ?? []))]
    await w.go(); await w.go(); w.start(); await w.go()
    assert.deepEqual(w.told('engineer'), ['To do: Send the reminder', 'Stop: step s1'], name)
    w.crew.engineer.api.current = current
  }
})
test('one they hold or finish themselves is never answered with a stop', async () => {
  const w = world()
  w.approve(); await w.go(); w.mark('s1', 'held', ENGINEER, 'tides', 'A question.'); await w.go()
  assert.equal(w.told('engineer').length, 1)
})
test('a step changed before its message went takes the message back', async () => {
  const w = world()
  w.crew.engineer.takes = 'not-sent'; w.approve(); await w.go()
  w.mark('s1', 'held', MATE, 'tides', 'Wait.'); await w.go()
  assert.deepEqual([w.crew.engineer.withdrawn.length, w.told('engineer').length], [1, 1])
})
test('given to a role the owner wasn’t shown, a step waits for them again', async () => {
  const w = world({ steps: [{ ...ONE, role: 'first-mate' }] })
  w.approve(); w.plan([ONE]); await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned], [[], []])
})
test('one they began when the owner asked them is not handed to them too', async () => {
  const w = world()
  w.crew.engineer.known = false; w.approve(); w.mark('s1', 'running'); w.crew.engineer.known = true; await w.go()
  assert.deepEqual([w.told('engineer'), w.assigned], [[], []])
  assert.deepEqual(await w.h.untold({ role: 'engineer', voyage: 'tides', step: 's1', result: 'It arrived.' }), { told: true })
  await w.h.untold({ role: 'engineer', voyage: 'tides', step: 's1', result: 'It arrived.' })
  assert.deepEqual(w.told('first-mate'), ['Engineer did “Send the reminder” without being given it'])
})

test('a result that isn’t built on what it was to be says so to First mate, and still arrives', async () => {
  const project = join(base, 'behind'), copy = join(project, '.claude/worktrees/engineer-1')
  fs.mkdirSync(project); fs.writeFileSync(join(project, 'a.txt'), 'one\n')
  git(project, 'init', '-q', '-b', 'main'); git(project, 'add', '.'); git(project, 'commit', '-qm', 'Start')
  git(project, 'worktree', 'add', '-q', '-b', 'engineer-1', copy)
  fs.writeFileSync(join(project, 'a.txt'), 'two\n'); git(project, 'commit', '-qam', 'Since')
  const w = world({ project }), wait = async test => { for (let i = 0; i < 100 && !test(); i++) await new Promise(go => setTimeout(go, 20)) }
  w.approve(); await w.go(); await wait(() => w.told('engineer').length)
  fs.writeFileSync(join(copy, 'b.txt'), 'made\n'); w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(await keep(copy, project))]); w.crew.engineer.state = 'idle'
  await w.go(); await wait(() => w.told('first-mate').length); await w.go()
  assert.deepEqual(w.told('first-mate'), ['Engineer reported “Send the reminder”'])
  const { text } = w.crew['first-mate'].thread[0]
  assert.ok(text.includes(`they aren’t in it:\n- ${git(project, 'rev-parse', '--short', 'HEAD')}, the project as it is committed now`), text)
  assert.ok(text.includes('It arrived.'))
})
test('uncommitted changes are said to both and on the step, and accepted work is brought in only when nothing stands in the way', async () => {
  const project = join(base, 'project'), copy = join(project, '.claude/worktrees/engineer-1')
  fs.mkdirSync(project); fs.writeFileSync(join(project, 'a.txt'), '9:00\n')
  git(project, 'init', '-q', '-b', 'main'); git(project, 'add', '.'); git(project, 'commit', '-qm', 'Start')
  git(project, 'worktree', 'add', '-q', '-b', 'engineer-1', copy)
  const w = world({ steps: [ONE, TWO], project })
  w.approve(); await w.go()
  // The crew's own copies in the project are no change of the owner's.
  for (let i = 0; i < 100 && !w.told('engineer').length; i++) await new Promise(go => setTimeout(go, 20))
  assert.equal(w.hand().hand.behind, undefined)
  assert.ok(w.crew.engineer.thread[0].text.includes(git(project, 'rev-parse', '--short', 'HEAD')))
  fs.writeFileSync(join(copy, 'b.txt'), 'made\n')
  const first = await keep(copy, project)
  w.mark('s1', 'running'); w.report('s1', 'tides', [refTo(first)]); w.crew.engineer.state = 'idle'
  fs.writeFileSync(join(project, 'a.txt'), '8:30\n')
  await w.go(); for (let i = 0; i < 100 && w.told('first-mate').length < 2; i++) await new Promise(go => setTimeout(go, 20))
  assert.equal(w.hand('s2').hand.behind, true)
  assert.match(w.crew.engineer.thread.at(-1).text, /changes that aren’t committed/)
  assert.ok(w.told('first-mate').includes('Engineer has started “Add snooze”'))
  assert.equal(fs.readFileSync(join(copy, 'a.txt'), 'utf8'), '9:00\n')
  // The second result stands on the first, which nobody has accepted.
  fs.writeFileSync(join(copy, 'c.txt'), 'more\n')
  const second = await keep(copy, project), ask = step => w.h.bring({ voyage: 'tides', step })
  w.mark('s2', 'running'); w.report('s2', 'tides', [refTo(second)])
  await assert.rejects(ask('s2'), /hasn’t accepted/)
  w.accept('s2')
  assert.match((await ask('s2')).wait, /hasn’t accepted: Send the reminder/)
  w.accept('s1')
  const dirty = await ask('s1')
  assert.deepEqual([dirty.uncommitted_files, dirty.branch, dirty.commit], [1, 'main', first])
  assert.match(dirty.wait, /aren’t committed/)
  await w.go(); await w.h.follow(); for (let i = 0; i < 100 && !w.hand('s1').hand; i++) await new Promise(go => setTimeout(go, 20))
  assert.deepEqual([w.hand('s1').hand.state, w.hand('s1').hand.placed], ['accepted', false])
  git(project, 'commit', '-qam', 'Earlier')
  assert.match((await ask('s1')).next, /merge --no-ff/)
  assert.ok(!w.crew['first-mate'].thread.some(i => i.text.includes('aren’t in it')), 'both had what they were to be built on')
  git(project, 'merge', '-q', '--no-ff', '-m', 'Bring it in', first)
  assert.deepEqual([await ask('s1'), w.hand('s1').hand.placed, (await ask('s2')).in_the_project], [{ in_the_project: true }, true, false])
})
