'use strict'
// node --test desktop/tests/attention.cjs. The one list of what needs the owner (attention.cjs), and the places
// in the window that read it. The Mac is a fake that records: no notification is sent and no Dock is touched.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { today, open, words, BLANK, fits } = require('../attention.cjs')

const out = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'attention-')))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out,
  'workspace/components/journal.ts', 'workspace/components/attention.ts', 'workspace/components/missions.ts', 'workspace/components/crew-conversation.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const page = require(join(out, 'components/journal.js')), { attention } = require(join(out, 'application/attention.js'))
const { crewRailRow, crewHomeMate } = require(join(out, 'components/crew-conversation.js'))
const { noticeRows } = require(join(out, 'components/attention.js'))

const at = '2026-12-16T21:30:00Z', by = { level: 'recorded', by: 'first-mate', agent: true, at }
const ask = (entry, more = {}) => ({ ...by, entry, seq: 1, question: `Question ${entry}?\nWhat it means`, options: ['Yes', 'No'], waiting: 'owner', ...more })
const work = (entry, more = {}) => ({ entry, step: 'a', holder: { role: 'engineer' }, ...by, checks: [], handback: { entry: entry + '-h', outcome: 'Done.', claims: [], commits: [], refs: [], ...by }, ...more })
const view = (more = {}) => ({ state: 'ready', read: at, revision: 1, partial: false, omitted: 0, sitting: {}, steps: [], decisions: [], decided: [],
  voyage: { slug: 'maps', title: 'Maps', status: 'open', recorded: at }, voyages: [{ slug: 'maps', title: 'Maps', status: 'open', recorded: at }], ...more })
const from = (v, own) => today({ journal: () => v, own })()
const need = (id, more = {}) => ({ id, key: `decision:maps:${id}`, title: `Question ${id}?`, kind: 'question', voyage: 'maps', name: 'Maps', stuck: [], ...more })
const stuck = (id, more = {}) => need(id, { key: 'role:first-mate', kind: 'permission', stuck: ['First mate'], asks: 'command', title: 'First mate asks: List the files', inConversation: true, ...more })

function mac(needs = [], { settings = {}, where = 'away', known = true, on = true } = {}) {
  let kept = { ...BLANK, asked: true, ...settings }
  const m = { needs, where, known, on, log: [], saves: 0, changes: 0, fail: undefined }
  const source = () => ({ known: m.known, on: m.on, at: 1, heard: true, needs: m.needs, voyages: [{ slug: 'maps', name: 'Maps' }], unchecked: [] })
  source.settled = () => undefined
  m.list = open({ source, changed: () => m.changes++,
    record: { read: () => structuredClone(kept), save: r => fits(r) && !m.full ? (m.saves++, kept = structuredClone(r), true) : false },
    mac: { where: () => m.where, badge: n => m.log.push('badge ' + n), clear: () => m.log.push('clear'), settings: () => m.log.push('settings'), open: n => m.log.push('open ' + n?.id),
      show: (said, id, failed, shown) => { m.fail = failed; m.shown = shown; m.log.push('show ' + [said.title, said.subtitle, said.body].filter(Boolean).join(' / ')) } } })
  m.look = (next, moved) => { if (next) m.needs = next; m.log.length = 0; m.list.look(moved); return m.log.filter(x => !x.startsWith('badge')) }
  m.kept = () => kept
  m.log.length = 0
  return m
}

const rowsHTML = () => noticeRows().map(r => r.html).join('')

test('the list has what the Voyage’s own page counts, by the same rules', () => {
  const step = (id, assignment, more = {}) => ({ id, title: 'Step ' + id, status: 'running', ...by, assignment, ...more })
  const cases = {
    'waiting on the owner or on somebody else': view({ decisions: [ask('1'), ask('2', { waiting: 'person:nick' }), ask('3', { waiting: 'inspector' }), ask('4', { waiting: undefined })] }),
    answered: view({ decisions: ['recorded', 'recording', 'held', 'refused', 'unchecked'].map((s, i) => ask('' + i)), sitting: Object.fromEntries(['recorded', 'recording', 'held', 'refused', 'unchecked'].map((state, i) => [i, { kind: 'decision', state, said: 'Yes' }])) }),
    'an outrun plan': view({ decisions: [ask('1', { plan: { current: false } }), ask('2', { plan: { current: true } }), ask('3', { plan: { current: true } })],
      sitting: { 2: { kind: 'decision', state: 'stale', reason: 'plan_replaced', said: 'Yes' }, 3: { kind: 'decision', state: 'stale', reason: 'plan_replaced', said: 'Yes', at: '2026-12-17T00:00:00Z' } } }),
    results: view({ steps: [step('a', work('w1')), step('b', work('w2', { step: 'b', accepted: { acceptedBy: 'owner', judgment: 'Good' } })), step('c', work('w3', { step: 'c' }), { again: true }), step('d')],
      earlier: [{ step: 'd', title: 'Step d', assignment: work('w4', { step: 'd' }) }] }),
    'pressed results': view({ steps: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => step(id, work('w' + id, { step: id, ...(id === 'h' ? { replaced: true } : {}) }))), sitting: {
      wa: { kind: 'acceptance', state: 'stale', said: 'Good' }, wb: { kind: 'acceptance', state: 'stale', handback: 'old', said: 'Good' }, wc: { kind: 'return', state: 'recorded', handback: 'old', said: 'No' },
      wf: { kind: 'acceptance', state: 'stale', reworded: true, handback: 'wf-h', said: 'Good' }, wg: { kind: 'acceptance', state: 'recorded', handback: 'old', said: 'Good' },
      wd: { kind: 'acceptance', state: 'recording', handback: 'wd-h', said: 'Good' }, we: { kind: 'acceptance', state: 'stale', handback: 'we-h', said: 'Good' } } }),
    'on hold': view({ voyage: { slug: 'maps', title: 'Maps', status: 'held', recorded: at }, decisions: [ask('1')], steps: [step('a', work('w1'))] }),
  }
  for (const [name, v] of Object.entries(cases)) {
    const theirs = page.discussed(v).map(s => s.key.replace(/^\w+-/, '')).sort()
    assert.deepEqual(from(v).needs.map(n => n.key.split(':').pop()).sort(), theirs, name)
  }
})

test('a result in a Voyage that isn’t open is listed neither while that Voyage is on screen nor after', () => {
  const step = { id: 'a', title: 'Draw it', status: 'running', ...by, assignment: work('w1') }, finished = [{ n: 1, title: 'Draw it', by: 'engineer' }]
  for (const [status, wanted] of [['open', 1], ['held', 0], ['done', 0], ['abandoned', 0]]) {
    const maps = { slug: 'maps', title: 'Maps', status, recorded: at }, tides = { slug: 'tides', title: 'Tides', status: 'open', recorded: at }
    const results = v => from(v).needs.filter(n => n.kind === 'review').length
    assert.deepEqual([results(view({ voyage: maps, voyages: [maps, tides], steps: [step] })), results(view({ voyage: tides, voyages: [{ ...maps, finished }, tides] }))], [wanted, wanted], status)
  }
})

test('a message is left to the decision or the quiz it carries only where that says it didn’t go', () => {
  let ask
  const own = { stopped: listed => { ask = listed; return { reading: false, all: [] } }, planless: () => undefined, settled: () => undefined }
  const unsent = [{ key: 'a:b', voyage: 'maps', kind: 'decision', name: 'Which harbor?' }], row = { slug: 'maps', title: 'Maps', status: 'open', recorded: at }
  from(view({ unsent }), own)
  assert.deepEqual([ask([], 'maps'), ask(['a:b'], 'maps'), ask(['a:b', 'c:d'], 'maps'), ask(['c:d'], 'maps')], [false, true, false, false])
  from(view({ voyages: [{ ...row, quiz: { left: 0, total: 1, unsent: true } }] }), own)
  assert.deepEqual([ask(['c:d'], 'maps'), ask(['c:d'], 'tides'), ask([], 'maps')], [true, false, false])
  const says = plan => from(view({ voyages: [{ ...row, quiz: { left: 1, total: 1, plan } }] }), own).needs[0].title
  assert.deepEqual([says('approved'), says('changes'), ask(['c:d'], 'maps')], ['You approved this plan, but it wasn’t sent', 'You asked for changes, but it wasn’t sent', false])
})

test('a Voyage only the owner can move on is always in the list, once, with one number everywhere', () => {
  const words = 'First mate finished without a plan', same = 'First mate finished without changing the plan', row = (slug, more) => ({ slug, title: slug[0].toUpperCase() + slug.slice(1), status: 'open', recorded: at, ...more })
  const own = (all = []) => ({ stopped: () => ({ reading: false, all }), planless: (_, changes) => ({ id: 'm1', title: changes ? same : words, at: Date.parse(at) }), settled: () => undefined })
  const step = { id: 'a', title: 'Draw it', status: 'waiting', ...by }
  const talk = (id, more) => ({ id, key: 'role:first-mate', kind: 'stopped', title: 'First mate stopped before answering you', stuck: ['First mate'], inConversation: true, ...more })
  const asked = { steps: [step], quiz: { approval: { covers: [], answer: { choice: 'Ask for changes', state: 'recorded' }, anyway: 'p1', told: 'sent' } } }
  // What stands in the Voyage, whether it is the one on screen or another, and what the list has for it.
  const cases = {
    'no plan': [{}, { planned: false }, ['stopped']], 'a plan': [{ steps: [step] }, { planned: true }, []],
    'a question': [{ decisions: [ask('1')] }, { planned: false, waiting: 1, questions: [{ entry: '1', question: 'Question 1?', at }] }, ['question']],
    'its message not sent': [{}, { planned: false }, ['unsent'], [{ id: 'unread:first-mate', key: 'role:first-mate', kind: 'unsent', title: 'First mate doesn’t have your message', stuck: [], inConversation: true, voyage: 'maps' }]],
    'the same stop, in the conversation': [{}, { planned: false }, ['stopped'], [talk('stopped:m1')]],
    'another stop, in the conversation': [{}, { planned: false }, ['stopped', 'stopped'], [talk('stopped:m0', { voyage: 'tides' })], 1],
    'Claude’s limit': [{}, { planned: false }, ['limit'], [talk('stopped:m1', { kind: 'limit', count: 0, stuck: [] })], 0],
    'Claude’s limit on something else': [{}, { planned: false }, ['limit'], [talk('stopped:m0', { kind: 'limit', count: 0, stuck: [], voyage: 'tides' })], 0],
    'changes asked for, and the same plan': [asked, { planned: true, changing: true }, ['stopped']],
    'changes asked for, and a result to read': [{ ...asked, steps: [{ ...step, assignment: work('w') }] }, { planned: true, changing: true, finished: [{ n: 1, title: 'Draw it', by: 'engineer' }] }, ['review', 'stopped']],
    'changes asked for, and First mate asks': [asked, { planned: true, changing: true }, ['question'], [talk('q', { kind: 'question', voyage: 'maps' })]],
    'closed': [{ voyage: row('maps', { status: 'done' }) }, { planned: false, status: 'done' }, []], 'not read yet': [{ partial: true }, {}, []],
  }
  for (const [name, [here, there, wanted, talks, count = wanted.length]] of Object.entries(cases)) for (const shown of [true, false]) {
    const maps = row('maps', shown ? { ...here.voyage, changing: there.changing } : there), tides = row('tides')
    const v = shown ? view({ voyages: [maps], ...here }) : view({ voyage: tides, steps: [step], voyages: [tides, maps] }), list = from(v, own(talks)), says = name + (shown ? ', on screen' : ', elsewhere')
    assert.deepEqual(list.needs.map(n => n.kind), wanted, says)
    attention.take({ ...list, gone: {}, settings: {}, mac: 'on' })
    try {
      assert.deepEqual([attention.count('maps'), attention.count()], [count, count + Number(name.startsWith('another'))], says)
      assert.equal(page.voyageStands(v, maps).waits, count > 0, says + ': the sidebar')
      if (shown) assert.equal(page.needsHim(v).length, count, says + ': its page')
      if (name === 'changes asked for, and the same plan') {
        // Open, from Home, goes to First mate's own card on the page, which says how it ended and has the way on.
        assert.match(page.homeHTML(v), /First mate finished without changing the plan[\s\S]*data-notice="unchanged:maps:m1" data-slug="maps"[^>]*>Open</, says + ': Home')
        if (shown) assert.deepEqual([page.waitingIn(v).map(w => [w.tab, w.focus]), /data-work-at="changes"/.test(page.journalHTML(v))], [[['overview', 'work-over']], true])
      }
      if (name !== 'no plan') continue
      const home = page.homeHTML(v)
      assert.match(home, /data-count>1<[\s\S]*First mate finished without a plan[\s\S]*data-notice="planless:maps:m1" data-slug="maps"[^>]*>Open</, says + ': Home')
      if (shown) {
        // Its page has it on First mate's own card, and says neither that twice nor that nothing waits.
        const html = page.journalHTML(v)
        assert.match(html, /data-voyage-waiting[\s\S]*1 needs you/); assert.match(html, /data-work-at="plan"/); assert.deepEqual(page.waitingIn(v).map(w => [w.tab, w.focus]), [['overview', 'work-over']]); assert.doesNotMatch(html, /finished without a plan|Nothing needs you/)
        const more = { ...v, decisions: [ask('d9')] }; attention.take({ known: true, on: true, at: 1, unchecked: [], voyages: [], gone: {}, settings: {}, mac: 'on', needs: [...list.needs, ...from(more).needs] }); assert.match(page.journalHTML(more), /2 need you[\s\S]*<ul data-needs="part">/, 'the list lacks that one, so the number over it stays')
      }
    } finally { attention.take(undefined) }
  }
  // While its record is read again, it stays.
  let v = view({ voyage: row('tides'), steps: [step], voyages: [row('tides'), row('maps', { planned: false })] })
  const source = today({ journal: () => v, own: own() })
  source(); v = { ...v, voyages: [row('tides'), row('maps')] }
  assert.equal(source().needs.length, 1)
})

test('nothing read yet is not nothing waiting', () => {
  assert.equal(from(null).known, false)
  assert.equal(from(view(), { stopped: () => ({ reading: true, all: [] }), planless: () => undefined, settled: () => undefined }).known, false)
  assert.equal(from(view()).known, true)
  assert.equal(from({ state: 'empty', read: at }).known, true)
})

test('when the Engine stops answering the list stays, and says so', () => {
  let v = view({ decisions: [ask('1')] })
  const source = today({ journal: () => v })
  assert.equal(source().on, true)
  v = { state: 'unavailable' }
  assert.deepEqual([source().on, source().known, source().needs.length], [false, true, 1])
  v = view({ lost: 'unreachable' })
  assert.equal(source().on, false)
})

test('a quiz is one thing, its questions are not listed again, and another Voyage is named by what is known', () => {
  const v = view({ decisions: [ask('1'), ask('2')], quiz: { covers: ['1'] }, voyages: [
    { slug: 'maps', title: 'Maps', status: 'open', quiz: { left: 2, total: 3, next: 'Which harbor?\nThe one to start from', at }, waiting: 1 },
    { slug: 'tides', title: 'Tides', displayTitle: 'Tide tables', status: 'open', waiting: 2, oldest: { question: 'Which port?' }, unread: 'failed' },
    { slug: 'buoys', title: 'Buoys', status: 'open', waiting: 1, questions: [{ entry: 've_9', question: 'Red?', at }], unread: 'slow' },
    { slug: 'old', title: 'Old', status: 'done' }] })
  const { needs, unchecked } = from(v)
  assert.deepEqual(needs.map(n => [n.key, n.title, n.count ?? 1]), [['quiz:maps', 'Which harbor?', 1], ['decision:maps:2', 'Question 2?', 1], ['waiting:tides', '2 decisions', 2], ['decision:buoys:ve_9', 'Red?', 1]])
  assert.deepEqual(unchecked, ['Tide tables'])
  assert.deepEqual([needs[0].at, needs[0].more], [Date.parse(at), 'and 1 more question'])
  // Nothing in the Engine says who has stopped for a decision, so nobody is named.
  assert.ok(needs.every(n => !n.stuck.length))
})

test('opening a Voyage changes no number, and finished work keeps its name', () => {
  const row = (slug, more = {}) => ({ slug, title: slug, status: 'open', recorded: at, ...more })
  const step = { id: 'a', title: 'Draw it', status: 'running', ...by, assignment: work('w1') }, finished = [{ n: 1, title: 'Draw it', by: 'engineer' }]
  const open = (slug, rows, more = {}) => view({ voyage: row(slug), voyages: rows, ...more })
  let v = open('maps', [row('maps', { finished }), row('kelp')], { steps: [step] })
  const source = today({ journal: () => v }), ids = () => source().needs.map(n => n.id)
  const was = ids()
  assert.equal(was.length, 1)
  // Left just now, it is being read again as one of the others.
  v = open('kelp', [row('maps', { unread: 'reading' }), row('kelp')])
  assert.deepEqual(ids(), was)
  v = open('kelp', [row('maps', { finished }), row('kelp')])
  assert.deepEqual(ids(), was)
  // Read, and nothing waits there now.
  v = open('kelp', [row('maps'), row('kelp')])
  assert.deepEqual([ids(), source().unchecked], [[], []])
})

test('nothing is said to be all until each Voyage has been read once, or is taking long', () => {
  let unread = 'reading'
  const source = today({ journal: () => view({ voyages: [{ slug: 'maps', title: 'Maps', status: 'open' }, { slug: 'tides', title: 'Tides', status: 'open', unread }] }) })
  assert.equal(source().known, false)
  unread = undefined
  assert.equal(source().known, true)
  unread = 'reading'
  assert.equal(source().known, true)
})

test('a Mac notification comes for stuck work only, once, and one stands for all', () => {
  const m = mac()
  assert.deepEqual(m.look([need('q'), need('r', { kind: 'review' })]), [])
  assert.deepEqual(m.look([need('q'), stuck('a')]), ['show First mate can’t go on / Maps / First mate asks to run a command'])
  assert.deepEqual(m.look(), [])
  assert.deepEqual(m.look([stuck('a'), stuck('b', { title: 'First mate asks: Say where it is' })]), ['show First mate can’t go on / Maps / First mate asks to run a command. 1 more is stuck.'])
  assert.deepEqual(m.look([]), ['clear'])
  // The same one stuck again later is news again.
  assert.equal(m.look([stuck('a')]).length, 1)
})

test('nothing is sent while the owner is here, before they allow it, for a quiet Voyage, when off, or while the Engine is off', () => {
  for (const [name, options] of Object.entries({ here: { where: 'in' }, unasked: { settings: { asked: false } }, quiet: { settings: { quiet: ['maps'] } }, off: { settings: { stuck: false } }, lost: { on: false }, unread: { known: false } }))
    assert.deepEqual(mac([stuck('a', ['lost', 'unread'].includes(name) ? { inConversation: undefined } : {})], options).look(), [], name)
})

test('what was on screen is not told to somebody still at the Mac, and is once they have gone', () => {
  for (const gone of ['away', 'locked']) {
    const m = mac([stuck('a')], { where: 'in' })
    assert.equal(m.list.saw(['a', 'gone']), true)
    // Being on screen is not being told: they may have left before it came.
    assert.deepEqual(m.kept().told, [])
    m.where = 'near'
    assert.deepEqual(m.look(undefined, true), [])
    m.where = gone
    assert.equal(m.look(undefined, true).length, 1, gone)
    assert.deepEqual(m.look(undefined, true), [])
    assert.deepEqual(m.kept().told, ['a'])
  }
  const m = mac([stuck('a')])
  // The window can't say it was seen when nobody was there.
  assert.equal(m.list.saw(['a']), false)
  assert.equal(m.list.saw('a'), false)
})

test('one notification that failed doesn’t silence the next, nor is it tried over and over', () => {
  const m = mac([stuck('a')])
  assert.equal(m.look().length, 1)
  m.log.length = 0
  m.fail()
  assert.equal(m.list.read().mac, 'blocked')
  assert.deepEqual([m.log.filter(x => x.startsWith('show')), m.kept().told], [[], []])
  assert.deepEqual(m.look(), [])
  // Somebody new who is stuck is tried, and so is the first again once the owner has moved.
  assert.equal(m.look([stuck('a'), stuck('b')]).length, 1)
  m.fail()
  assert.equal(m.look(undefined, true).length, 1)
  m.shown()
  assert.equal(m.list.read().mac, 'on')
})

test('back from the Mac’s settings, Marlotte no longer says it was refused until it is again', () => {
  const m = mac([stuck('a')])
  m.look(); m.fail(); m.list.allow()
  m.where = 'in'; m.look(undefined, true)
  assert.equal(m.list.read().mac, 'on')
})

test('with the Engine away a request in a conversation is still told, and nothing the Engine said is', () => {
  const m = mac([stuck('old', { inConversation: undefined }), stuck('new')], { on: false })
  assert.equal(m.look().length, 1)
  assert.deepEqual(m.kept().told, ['new'])
  // It hasn't been reached since Marlotte opened, either.
  assert.equal(mac([stuck('new')], { on: false, known: false }).look().length, 1)
  // What is up loses its words when the Mac locks then too.
  m.where = 'locked'
  assert.deepEqual(m.look(undefined, true), ['show Something is stuck / Maps'])
})

test('a request this app has no words for is still told in none of the crew’s', () => {
  for (const asks of [undefined, 'constructor', 'Bearer x']) assert.deepEqual(words([stuck('a', { title: 'First mate asks: Bearer x', asks })], false, 1),
    { title: 'First mate can’t go on', subtitle: 'Maps', body: 'First mate asks to use a tool' })
  // A question is the owner's to see, on a Mac that isn't locked.
  assert.equal(words([stuck('a', { kind: 'question', title: 'Which harbor?' })], false, 1).body, 'Which harbor?')
  // A step's title is the crew's, so with results turned on it is in the list and in no notification.
  const m = mac([need('r', { kind: 'review', title: 'Review step 2, Bearer x' }), need('s', { kind: 'review', title: 'Review step 3, Bearer x' })], { settings: { review: true } })
  assert.deepEqual(m.look(), ['show A step is ready to review / Maps / And 1 more.'])
  m.where = 'locked'
  assert.deepEqual(m.look(undefined, true), ['show 2 things need you / Maps'])
  // One of each: only what is stuck is called that.
  assert.equal(words([stuck('a'), need('r', { kind: 'review' })], false, 2).body, 'First mate asks to run a command. And 1 more.')
})

test('closing takes the notification down, and nothing the crew does as it stops puts up another', () => {
  const m = mac([stuck('a')])
  assert.equal(m.look().length, 1)
  m.log.length = 0
  m.list.close()
  assert.deepEqual(m.log, ['clear'])
  assert.deepEqual([m.look([stuck('b')], true), m.log.filter(x => x.startsWith('show'))], [[], []])
})

test('Claude’s limit is listed last and not counted, on the mark, in the Dock or on Home', () => {
  const limit = stuck('l', { kind: 'limit', title: 'First mate reached Claude’s limit', stuck: [], count: 0, at: 1 })
  const m = mac([limit])
  m.look()
  assert.equal(m.list.read().needs.length, 1)
  assert.ok(!m.log.includes('badge 1'))
  m.needs = [limit, need('q')]; m.log.length = 0; m.list.look()
  assert.deepEqual([m.log.filter(x => x.startsWith('badge')), m.list.read().needs.map(n => n.id)], [['badge 1'], ['q', 'l']])
  const role = { name: 'first-mate', title: 'First mate', status: 'idle', halted: 'Reached Claude’s limit', thread: [{ kind: 'you', id: 'a', text: 'Hello' }] }
  const line = crewHomeMate({ state: 'ready', roles: [role] })
  assert.match(line, /Reached Claude’s limit/)
  assert.doesNotMatch(line, /Available|Hello/)
})

test('at Claude’s limit nobody is interrupted, as only time helps', () => {
  assert.deepEqual(mac([stuck('a', { kind: 'limit', title: 'First mate reached Claude’s limit', stuck: [] })]).look(), [])
})

test('a locked Mac names the Voyage and never the question', () => {
  const m = mac([stuck('a', { title: 'First mate asks: Make a file' })])
  assert.match(m.look()[0], /run a command/)
  m.where = 'locked'
  assert.deepEqual(m.look(undefined, true), ['show Something is stuck / Maps'])
  assert.deepEqual(words([need('q', { kind: 'review' }), need('r', { kind: 'review' })], true, 2), { title: '2 things need you', body: 'Maps' })
})

test('one that stopped by itself is said once, in its own words', () => {
  assert.deepEqual(words([stuck('s', { kind: 'stopped', title: 'First mate stopped before answering you' })], false, 1), { title: 'First mate stopped before answering you', subtitle: 'Maps', body: '' })
})

test('on the Mac: silent and one at a time, a press comes back, and a silent build does nothing at all', () => {
  const log = [], sent = [], { EventEmitter } = require('node:events'), Module = require('node:module')
  class Notification extends EventEmitter { constructor(o) { super(); this.o = o; sent.push(this) } show() { log.push('show') } static remove(id) { log.push('remove ' + id) } }
  const app = Object.assign(new EventEmitter(), { dock: { setBadge: s => log.push('badge ' + s) } }), powerMonitor = Object.assign(new EventEmitter(), { idle: 0, getSystemIdleTime: () => powerMonitor.idle })
  const load = Module._load
  Module._load = (id, ...rest) => id === 'electron' ? { app, Notification, powerMonitor, shell: {} } : load(id, ...rest)
  try {
    const { onMac } = require('../attention.cjs'), front = { on: true }, shown = []
    const real = onMac({ silent: false, front: () => front.on, reach() {} }), quiet = onMac({ silent: true, front: () => false, reach() {} })
    const told = [], list = { look: m => told.push(['look', m]), pressed: id => told.push(['pressed', id]) }
    real.follow(list)
    // Whatever an earlier run left up is taken down.
    assert.deepEqual(log.splice(0), ['remove marlotte-attention'])
    assert.equal(real.where(), 'in')
    front.on = false
    assert.equal(real.where(), 'near')
    powerMonitor.idle = 301
    assert.equal(real.where(), 'away')
    powerMonitor.emit('lock-screen')
    assert.equal(real.where(), 'locked')
    real.show({ title: 'A', body: '' }, 'x', () => told.push('failed'), () => shown.push(1)); real.badge(2); real.badge(0); real.clear()
    assert.equal(sent[0].o.silent, true)
    sent[0].emit('show'); sent[0].emit('click'); sent[0].emit('failed')
    assert.equal(shown.length, 1)
    assert.deepEqual(told, [['look', true], ['pressed', 'x'], 'failed'])
    assert.deepEqual(log, ['show', 'badge 2', 'badge ', 'remove marlotte-attention'])
    log.length = 0
    quiet.follow(list); quiet.show({ title: 'A' }, 'x', () => {}); quiet.badge(2); quiet.clear()
    assert.deepEqual([log, sent.length], [[], 1])
  } finally { Module._load = load }
})

test('the Dock has the count only when it is known and current', () => {
  const m = mac([need('a', { count: 3 }), stuck('b')])
  m.list.look()
  m.on = false; m.list.look()
  m.on = true; m.list.look()
  assert.equal(m.list.set({ badge: false }), true)
  assert.deepEqual(m.log.filter(x => x.startsWith('badge')), ['badge 4', 'badge 0', 'badge 4', 'badge 0'])
})

test('the Mac is asked by a press, and a refusal opens its settings next time', () => {
  const m = mac([], { settings: { asked: false } })
  assert.equal(m.list.read().mac, 'unasked')
  m.list.allow()
  assert.equal(m.list.read().mac, 'on')
  assert.equal(m.log[0], 'show Marlotte can tell you when work is stuck')
  m.fail()
  assert.equal(m.list.read().mac, 'blocked')
  m.log.length = 0
  m.list.allow()
  assert.deepEqual(m.log, ['settings'])
})

test('settings take only what they are, and one that can’t be saved is not in force', () => {
  const m = mac()
  for (const bad of [null, { told: [] }, { asked: false }, { stuck: 'yes' }, { quiet: [1] }]) assert.equal(m.list.set(bad), false)
  m.full = true
  assert.equal(m.list.set({ stuck: false }), false)
  assert.equal(m.list.read().settings.stuck, true)
})

test('a press on a notification opens what still waits, or only Marlotte', () => {
  const m = mac([stuck('a')])
  m.look()
  m.log.length = 0
  m.list.pressed('a'); m.list.pressed('gone')
  assert.deepEqual(m.log, ['open a', 'open undefined'])
})

test('that Marlotte stayed open is said once on this Mac', () => {
  const m = mac()
  assert.equal(m.list.read().stayed, undefined)
  m.list.closed()
  assert.equal(m.list.read().stayed, true)
  m.list.saidStayed(); m.list.closed()
  assert.equal(m.list.read().stayed, undefined)
})

test('whoever has stopped comes first, then the oldest, and one that is gone says how it ended', () => {
  const m = mac([need('new', { at: 9 }), need('undated'), need('old', { at: 1 }), stuck('s', { at: 10 })])
  m.list.look()
  assert.deepEqual(m.list.read().needs.map(n => n.id), ['s', 'old', 'new', 'undated'])
  m.look([need('new')])
  assert.equal(m.list.read().gone.old, 'Settled')
  const changes = m.changes
  m.look()
  assert.equal(m.changes, changes)
})

// ---- The places that read it ----
const shown = (v, more = {}) => attention.take({ known: true, on: true, at: 1, unchecked: [], voyages: [{ slug: 'maps', name: 'Maps' }], gone: {}, settings: { stuck: true, review: false, badge: true, quiet: [] }, mac: 'on', needs: from(v).needs, ...more })
after(() => attention.take(undefined))

test('Home, the sidebar, a card and the Voyage give the one number', () => {
  const v = view({ decisions: [ask('1'), ask('2')] })
  shown(v, { needs: [...from(v).needs, stuck('toolu_1')] })
  const [home, row, voyage] = [page.homeHTML(v), page.railWork(v), page.journalHTML(v)]
  assert.match(home, /Needs you<\/span><span data-count>3</)
  assert.match(row, />3 need you</)
  assert.match(voyage, /Needs you<\/span><span data-count>3</)
  assert.match(voyage, /First mate asks: List the files/)
  assert.equal(page.voyageStands(v, v.voyages[0]).word, 'Needs you')
  // A Voyage only the Engine's count is known for has the number too.
  shown(v, { needs: [need('w', { count: 2, voyage: 'tides' })] })
  assert.equal(attention.waits('tides'), '2 need you')
})

test('with no Voyage yet, what needs the owner is on Home above the way to start one', () => {
  attention.take({ known: true, on: true, at: 1, unchecked: [], voyages: [], gone: {}, settings: {}, mac: 'on', needs: [stuck('toolu_1', { voyage: undefined, name: undefined })] })
  const html = page.homeHTML({ state: 'empty', read: at }, undefined, true, true, '<button>New Voyage</button>')
  assert.match(html, /Needs you<\/span><span data-count>1<[\s\S]*First mate asks: List the files[\s\S]*Tell First mate what you want to make/)
  attention.take({ ...attention.now(), needs: [] })
  assert.doesNotMatch(page.homeHTML({ state: 'empty', read: at }, undefined, true, true, '<button>New Voyage</button>'), /Needs you/)
})

test('a quiz is the first row of its Voyage’s Needs you, counted there, and the Plan only says that it waits', () => {
  const q = i => ({ entry: 'q' + i, question: `Which harbor ${i}?`, choices: [{ choice: 'A' }, { choice: 'B' }] }), brief = more => ({ left: 2, total: 2, next: 'Which harbor 1?', at, ...more })
  const of = (quiz, b, more) => { const v = view({ quiz: { covers: ['q1', 'q2'], ...quiz }, ...more }); return { ...v, voyages: [{ ...v.voyages[0], quiz: b }] } }
  const both = v => { shown(v); const html = page.journalHTML(v), n = attention.count('maps')
    assert.match(html, new RegExp(`Needs you</span><span data-count>${n}<`)); assert.match(page.homeHTML(v), new RegExp(`Needs you</span><span data-count>${n}<`))
    assert.equal((html.match(/data-need="/g) ?? []).length, n); assert.doesNotMatch(html, /data-quiz-line/); return html }
  let v = of({ id: 'z', questions: [q(1), q(2)], answers: [null, null] }, brief(), { decisions: [ask('q1'), ask('q2'), ask('3')] })
  let html = both(v); assert.match(html, /<ul data-needs>/, 'the list has all the head counts, so the number over it hides')
  assert.match(html, /<li data-need="quiz" data-need-card>[\s\S]*First mate has 2 questions[\s\S]*Which harbor 1\?[\s\S]*data-open-waiting="quiz"[\s\S]*data-need="3"/); assert.equal((html.match(/data-open-waiting="quiz"/g) ?? []).length, 1)
  // Its own row says it, so Now doesn't. A Plan he put on the page has no row of its own, and still does.
  const now = html.match(/<section data-now[\s\S]*?<\/section>/)[0]; assert.doesNotMatch(now, /First mate has questions/); assert.match(html.replace(now, ''), /First mate has questions for you before it plans\./); assert.match(html, /id="open-quiz"[^>]*>Answer<\/button>/); assert.match(both(of({ id: 'z', questions: [q(1), q(2)], answers: [0, 0].map(() => ({ pick: 0, state: 'recorded' })), unsent: 'no', told: 'no' }, brief({ left: 0, unsent: 'no' }))), /id="open-quiz"[^>]*>Open<\/button>/, 'nothing left to answer, so it doesn’t say so')
  // Alone, and even with someone stuck, it is there and first.
  html = both(of({ id: 'z', questions: [q(1)], answers: [null] }, brief({ left: 1, total: 1 })))
  assert.match(html, /<button[^>]*id="open-quiz"[^>]*class="primary"/)
  // What First mate lacks is said, and the row leads to where it is sent.
  html = both(of({ id: 'z', questions: [q(1)], answers: [{ pick: 0, words: '', state: 'recorded' }], told: 'not-sent', unsent: true }, { left: 0, total: 1, unsent: true }))
  assert.match(html, /<li data-need="quiz">[\s\S]*First mate doesn’t have all your answers[\s\S]*data-open-waiting="quiz"/)
  // A plan is read and approved in the Plan. The row leads there.
  v = of({ approval: { open: 'p1', covers: ['p1'] } }, { left: 0, total: 0, plan: 'approve' }, { decisions: [ask('p1')], steps: [{ id: 'a', title: 'Draw it', status: 'waiting', ...by }] })
  html = both(v)
  assert.match(html, /<li data-need="plan" data-need-card>[\s\S]*The plan is ready<[\s\S]*data-open-waiting="plan"/)
})

test('while the Engine is off no place gives a number or says that nothing waits', () => {
  const v = view({ decisions: [ask('1')], lost: 'unreachable' })
  shown(v, { on: false })
  assert.match(page.homeHTML(v), /Needs you/)
  // The Voyage's own page calls them previous updates then.
  for (const html of [page.homeHTML(v), page.journalHTML(v)]) { assert.match(html, /Question 1/); assert.doesNotMatch(html, /data-count|Nothing needs you/) }
  assert.match(page.railWork(v), /Needed you when last checked/)
  assert.equal(page.voyageStands(v, v.voyages[0]).word, 'Needed you')
})

test('when the Engine can say who has stopped, every place names them with nothing else changed', () => {
  const v = view({ decisions: [ask('1')] })
  shown(v, { needs: [need('1', { stuck: ['Engineer', 'Inspector'] })] })
  assert.match(page.homeHTML(v), /<strong>Engineer and Inspector can’t go on<\/strong>/)
  assert.match(page.journalHTML(v), /<strong>Engineer and Inspector can’t go on<\/strong>/)
  // Its own card doesn't say it again.
  assert.doesNotMatch(page.sittingHTML(v, '1'), /can’t go on until you answer/)
})

test('words from the crew are never markup, and a window with no list reads the journal as before', () => {
  const bad = '<img src=x onerror=1>', v = view()
  shown(v, { needs: [need('x"y', { title: bad, name: bad, stuck: [bad] })], voyages: [{ slug: 'a"b', name: bad }] })
  for (const html of [page.homeHTML(v), rowsHTML()]) { assert.doesNotMatch(html, /<img/); assert.doesNotMatch(html, /="x"y|="a"b/) }
  attention.take(undefined)
  assert.match(page.homeHTML(view({ decisions: [ask('1')] })), /data-open-sitting="1"/)
  assert.deepEqual(noticeRows(), [])
})

test('the sidebar marks whoever has stopped', () => {
  shown(view())
  const role = { name: 'first-mate', title: 'First mate', status: 'didnt-start', thread: [], halted: 'Couldn’t sign in' }
  assert.match(crewRailRow(role), /data-lamp="wait"[\s\S]*Couldn’t sign in/)
  assert.doesNotMatch(crewRailRow(role), /Didn't start/)
})

test('Settings can’t send what the Mac won’t show, and knows which rows were changed', () => {
  shown(view(), { mac: 'unasked' })
  assert.match(rowsHTML(), /data-allow-notifications>Allow notifications</)
  assert.match(rowsHTML(), /role="switch"[^>]*data-told="stuck"[^>]*aria-checked="true"[^>]* disabled/)
  assert.deepEqual(noticeRows().filter(r => r.altered), [])
  const settings = { stuck: true, review: true, badge: false, quiet: ['a'] }
  shown(view(), { mac: 'on', settings, voyages: [{ slug: 'a', name: 'Tide tables' }] })
  assert.deepEqual(noticeRows().filter(r => r.altered).map(r => r.id), ['review', 'badge', 'quiet.a'])
  assert.doesNotMatch(rowsHTML(), /disabled/)
})

test('an answer First mate hasn’t been given is in the list, on Home and in its Voyage, and counted once in each', () => {
  const t = { key: 'q1:a1', kind: 'decision', target: 'q1', name: 'Which port?', how: 'not-sent' }
  const v = view({ told: [t], unsent: [{ ...t, voyage: 'maps' }] })
  const { needs } = from(v)
  shown(v)
  assert.deepEqual(needs.map(n => [n.title, n.kind, n.voyage, n.stuck.length]), [['You answered “Which port?”', 'unsent', 'maps', 0]])
  assert.match(page.homeHTML(v), /<span data-count>1<\/span>[\s\S]*You answered “Which port\?”[\s\S]*Not sent to First mate/)
  const html = page.journalHTML(v)
  assert.equal(html.match(/data-untold/g).length, 1)
  assert.match(html, /<span data-count>1<\/span>[\s\S]*data-untold[\s\S]*id="tell-q1:a1"/)
  assert.doesNotMatch(html, /Nothing needs you/)
  // With a question too, both are one list with one filled button.
  const both = view({ decisions: [ask('1')], told: [t], unsent: [{ ...t, voyage: 'maps' }] })
  shown(both)
  const lead = page.journalHTML(both).match(/<section data-waiting[\s\S]*?<\/section>/)[0]
  assert.match(lead, /<span data-count>2<\/span>[\s\S]*<ul data-needs>[\s\S]*data-need="1"[\s\S]*data-untold[\s\S]*<\/ul>/)
  assert.equal(lead.match(/class="primary"/g).length, 1)
})

test('a lost record is one thing to know, and only Home puts it away', () => {
  const v = view({ gone: { at, count: 5, of: [{ name: 'Fold?', voyage: 'Tide tables' }] } })
  const { needs } = from(v)
  shown(v)
  assert.deepEqual(needs.map(n => [n.title, n.more, n.key, n.voyage]), [['5 earlier answers may not have reached First mate', '“Fold?” in Tide tables · 4 more', 'screen:home', undefined]])
  assert.match(page.homeHTML(v), /<span data-count>1<\/span>[\s\S]*no record of what First mate was sent before[\s\S]*id="seen-gone" data-quiz-press="records-seen"/)
})
