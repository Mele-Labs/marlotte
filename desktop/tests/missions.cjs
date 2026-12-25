'use strict'
// node --test desktop/tests/missions.cjs. The rail's Missions group the Voyages the Engine
// lists by the scope it recorded, and say nothing it didn't record.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { join } = require('node:path')

const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'missions-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', base,
  'workspace/components/missions.ts'], { cwd: join(__dirname, '../..'), stdio: 'inherit' })
const { missionOf, grouped, missionHTML, missionBack, missionRail, shownMission } = require(join(base, 'components/missions.js'))
const { homeHTML, journalHTML, waitingIn, railVoyage, voyageStands, when } = require(join(base, 'components/journal.js'))

const early = '2026-12-10T09:00:00Z', late = '2026-12-16T21:30:00Z'
const v = (slug, scope, more = {}) => ({ slug, title: 'Voyage ' + slug, status: 'open', recorded: early, ...(scope === undefined ? {} : { scope }), ...more })
const ready = (voyages, slug = voyages[0].slug, more = {}) => ({ state: 'ready', read: late, voyage: { slug, title: 'Voyage ' + slug, status: 'open', recorded: early },
  steps: [], decisions: [], decided: [], omitted: 0, partial: false, sitting: {}, voyages, ...more })
const words = html => html.replace(/<svg.*?<\/svg>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

test('only the Engine\'s own Mission scope names a Mission', () => {
  assert.equal(missionOf('mission:operator-loop'), 'operator-loop')
  assert.equal(missionOf('mission:' + 'a'.repeat(64)), 'a'.repeat(64))
  for (const bad of [undefined, '', 'ship', 'mission', 'mission:', 'mission:-a', 'mission:A', 'mission:a b', 'mission:a\n', 'mission:a:b', ' mission:a',
    'mission:a/b', 'Mission:a', 'mission:' + 'a'.repeat(65), 'mission:\u0430']) assert.equal(missionOf(bad), undefined, JSON.stringify(bad))
})

test('mixed scopes: each Voyage is in exactly one group, by exact ID, in the list\'s order', () => {
  const all = [v('a', 'mission:loop'), v('b', 'ship'), v('c', 'mission:loop-2'), v('d', 'fleet:x'), v('e', 'mission:loop'), v('f'), v('g', 'ship')]
  const g = grouped(all)
  assert.deepEqual([...g.missions].map(([id, list]) => [id, list.map(x => x.slug)]), [['loop', ['a', 'e']], ['loop-2', ['c']]])
  assert.deepEqual(g.ship.map(x => x.slug), ['b', 'g'])
  assert.deepEqual(g.other.map(x => x.slug), ['d', 'f'])
})

test('IDs that are property names elsewhere are only IDs', () => {
  const g = grouped([v('a', 'mission:constructor'), v('b', 'mission:valueof'), v('c', 'mission:constructor')])
  assert.deepEqual([...g.missions].map(([id, list]) => [id, list.length]), [['constructor', 2], ['valueof', 1]])
})

test('a Mission\'s page lists only its Voyages, on the cards Home uses, with only the state recorded', () => {
  const all = [v('a', 'mission:loop', { started: true }), v('b', 'mission:loop', { started: false }), v('c', 'mission:loop'), v('d', 'mission:loop', { status: 'held' }),
    v('e', 'mission:loop', { status: 'new-word' }), v('x', 'ship'), v('y', 'mission:loop-2'), v('z')]
  const html = missionHTML(ready(all, 'x'), 'loop'), cards = s => s.match(/<li><button[\s\S]*?<\/button><\/li>/g)
  assert.deepEqual(cards(html).map(words), ['Voyage a Running', 'Voyage b Not started', 'Voyage c Open', 'Voyage d On hold', 'Voyage e Unknown'])
  const bare = s => s.replace(/ id="group-voyage-[^"]*"/, ''), home = [all, all.slice(3)].flatMap(some => cards(homeHTML(ready(some, 'x')))).map(bare) // Home has three at a time.
  for (const card of cards(html).map(bare).slice(0, 4)) assert(home.includes(card), card)
  assert.doesNotMatch(html, /aria-current/)
  assert.doesNotMatch(words(html), /next|progress|health|%|wait/i)
})

test('what needs the owner is said on the Voyage it is in, and only where it can be answered', () => {
  const all = [v('a', 'mission:loop'), v('b', 'mission:solo')]
  const asks = ready(all, 'a', { decisions: [{ entry: 've_1', question: 'Q?', options: [], waiting: 'owner', level: 'recorded' }] })
  assert.match(words(missionHTML(asks, 'loop')), /Voyage a Waiting on you/)
  assert.match(missionHTML(asks, 'loop'), /data-slug="a" aria-current="true"/)
  assert.doesNotMatch(missionHTML(asks, 'solo'), /Needs you|Waiting on you/)
  // Read only, nothing can be answered here, so nothing is said to wait.
  assert.doesNotMatch(missionHTML({ ...asks, sitting: undefined }, 'loop'), /Needs you|Waiting on you/)
})

test('what a crew member asks in its conversation needs the owner on Home, the card, the rail and the Voyage it is about', () => {
  const step = (id, more) => ({ id, title: 'Step ' + id, status: 'running', level: 'recorded', at: late, ...more })
  const ask = { role: 'first-mate', kind: 'permission', voyage: 'a', step: 's1' }
  const view = ready([v('a', 'ship', { started: false }), v('b', 'ship', { started: true })], 'a', { asking: [ask, ask], steps: [step('s1'), step('s2')] })
  assert.deepEqual(view.voyages.map(r => voyageStands(view, r).word), ['Waiting on you', 'Running'])
  assert.match(railVoyage(view.voyages[0], 'asked'), /^<span data-lamp="wait"[^>]*><\/span>.*Voyage a<\/span><small data-rail-work>Waiting on you</)
  const home = homeHTML(view), page = journalHTML(view)
  assert.match(words(home), /^Needs you 1 First mate needs your permission Voyage a Open/)
  assert.match(home, /data-open-asker="first-mate" class="primary"/)
  assert.doesNotMatch(words(home), /Not started/)
  assert.match(page, /<li data-need="first-mate"[^>]*>.*?First mate needs your permission.*?data-open-asker="first-mate"/s)
  assert.match(page, /data-step="s1".*?<span>Waiting on you<\/span>.*?data-step="s2".*?<span>In progress<\/span>/s)
  // The Voyage's “1 needs you” names it once, and opens that conversation.
  assert.deepEqual(waitingIn(view), [{ key: 'ask:first-mate:permission', tab: 'overview', name: 'First mate needs your permission', asker: 'first-mate' }])
  // The Engine away, the conversation is still this app's own. About no Voyage, it is on Home alone.
  assert.match(words(homeHTML({ ...view, lost: 'unreachable' })), /First mate needs your permission/)
  const loose = { ...view, asking: [{ role: 'engineer', kind: 'question' }] }
  assert.match(words(homeHTML(loose)), /^Needs you 1 Engineer has a question for you Open/)
  assert.doesNotMatch(journalHTML(loose), /data-open-asker/)
  assert.deepEqual(loose.voyages.map(r => voyageStands(loose, r).word), ['Not started', 'Running'])
})

test('once the owner has accepted all of it, every place says so and the Voyage leads with the result', () => {
  const work = (by, more) => ({ entry: 've_' + by, holder: { role: 'engineer' }, checks: [], level: 'recorded', by: 'first-mate', agent: true, at: late,
    handback: { entry: 've_h', outcome: 'There are <3> notes.', claims: [], commits: [], refs: [], level: 'recorded', by: 'engineer', agent: true, at: late },
    accepted: { acceptedBy: 'owner', own: true, judgment: 'Accepted.', level: 'recorded', by, agent: by !== 'owner', at: late }, ...more })
  // The host says it, from the whole journal (acceptance.cjs), and no screen works it out again.
  const one = (assignment, accepted) => ready([v('a', 'ship', { started: true, ...(accepted ? { accepted } : {}) })], 'a',
    { steps: [{ id: 's1', title: 'Count them', status: 'running', level: 'recorded', at: late, assignment, ...(accepted ? { accepted } : {}) }] })
  const view = one(work('owner'), true), page = journalHTML(view)
  assert.equal(voyageStands(view, view.voyages[0]).word, 'Accepted')
  assert.match(railVoyage(view.voyages[0]), /<small data-rail-work>Accepted<\/small>$/)
  assert.ok(page.indexOf('There are &lt;3&gt; notes.') < page.indexOf('id="journal-plan"'))
  assert.match(words(page), /You accepted everything 1 step, on \S.* What you accepted (?:\S+ )?Count them There are &lt;3&gt; notes\. \S/)
  assert.doesNotMatch(words(page + homeHTML(view)), /Running|In progress/)
  // Said by a crew member, or of work that has changed since, it isn't the owner's.
  for (const a of [work('first-mate'), work('owner'), work('owner', { changed: true })]) assert.doesNotMatch(journalHTML(one(a)), /data-accepted-work/)
})

test('a Mission gone from the list, a list not read and a lost connection each say so', () => {
  assert.match(missionHTML(ready([v('a', 'ship')]), 'loop'), /No Voyages recorded in this Mission\./)
  assert.match(missionHTML(null, 'loop'), /role="status">Reading the journal…/)
  const down = missionHTML({ state: 'unreachable' }, 'loop')
  assert.match(down, /role="status">Engine not answering/)
  assert.doesNotMatch(down, /No Voyages recorded/)
  const lost = missionHTML(ready([v('a', 'mission:loop')], 'a', { lost: 'unreachable' }), 'loop')
  assert.match(lost, /role="status">Connection lost · As of/)
  assert.match(lost, /data-slug="a"/)
})

test('hostile titles, slugs and scopes are only text', () => {
  const x = '"><img src=x onerror=alert(1)>'
  const all = [v(x, 'mission:loop', { title: x }), v('b' + x, x, { title: x })]
  for (const html of [missionHTML(ready(all, x), 'loop'), missionRail(x, true), missionBack(x), missionHTML(null, x), homeHTML(ready(all, x), x)])
    assert.doesNotMatch(html, /<img|"">/)
})

test('the way back from a Voyage is only to a Mission recorded for the one shown', () => {
  const all = [v('a', 'mission:loop'), v('b', 'ship'), v('c')]
  assert.equal(shownMission(ready(all, 'a')), 'loop')
  assert.equal(shownMission(ready(all, 'b')), undefined)
  assert.equal(shownMission(ready(all, 'c')), undefined)
  assert.equal(shownMission({ ...ready(all, 'a'), voyages: undefined }), undefined)
  assert.equal(shownMission(null), undefined)
  assert.match(missionBack('loop'), /data-mission="loop"/)
})

test('a Mission\'s rail row is its ID, and says what waits only when something does', () => {
  assert.equal(words(missionRail('operator-loop', false)), 'operator-loop')
  assert.equal(words(missionRail('operator-loop', true)), 'operator-loop , Needs you')
  assert(!missionRail('operator-loop', false).includes('data-rail-waits'))
  assert(!missionRail('<img src=x>', true).includes('<img'))
})

const holder = { role: 'crew:engineer', provider: 'claude' }
const step = (id, status, more = {}) => ({ id, title: 'Step ' + id, status, order: 1, ...more })

test('Home shows the Voyage read and its Mission, and leaves out what isn\'t recorded', () => {
  const html = homeHTML(ready([v('a', 'mission:operator-loop')]), 'operator-loop')
  assert.match(html, /data-mission="operator-loop"/)
  assert.equal(words(html), 'Missions Operator loop Voyage a Not planned yet')
  assert(!/data-home-needs|data-home-underway|blockquote/.test(html))
  assert.match(html, /id="home-continue" data-home-continue/)
})

test('Home shows three Voyages of a Mission, those that wait or are worked on first, and a way to the rest', () => {
  const list = ['a', 'b', 'c', 'd', 'e', 'f'].map(x => v(x, 'mission:sea')), shown = html => [...html.matchAll(/data-voyage-state/g)].length
  const names = html => [...html.replace(/^[\s\S]*?data-home-work/, '').matchAll(/<strong>Voyage (.)<\/strong>/g)].map(m => m[1]).join('')
  assert.equal(names(homeHTML(ready(list, 'a'))), 'abc')
  const html = homeHTML(ready(list.map(x => x.slug === 'f' ? { ...x, started: true, waiting: 1 } : x.slug === 'e' ? { ...x, started: true } : x), 'a'))
  assert.equal(names(html), 'fea'); assert.equal(shown(html), 3)
  assert.match(html, /<button type="button" data-home-more data-mission="sea">3 more in Sea<svg/)
  // Every one that waits is there, however many. One that begins to wait while Home is open moves nothing.
  const five = homeHTML(ready(list.map(x => x.slug === 'b' ? x : { ...x, started: true, waiting: 1 }), 'b')); assert.equal(names(five), 'acdef'); assert.match(five, />1 more in Sea</)
  const kept = {}, at = all => names(homeHTML(ready(all, 'a'), undefined, true, false, '', [], kept)); assert.equal(at(list), 'abc'); assert.equal(at(list.map(x => x.slug === 'e' ? { ...x, started: true, waiting: 1 } : x)), 'abc'); kept.kept = undefined; assert.equal(at(list.map(x => x.slug === 'e' ? { ...x, started: true, waiting: 1 } : x)), 'eab')
  // Three are all there, in their own order, and so is every one that is in no Mission.
  for (const all of [list.slice(0, 3), list.map(x => ({ ...x, scope: 'ship' }))]) { const h = homeHTML(ready(all, 'a')); assert.equal(names(h), all.map(x => x.slug).join('')); assert.doesNotMatch(h, /data-home-more/) }
})

test('Home puts a Mission where something waits or runs first, and keeps that order while it is looked at', () => {
  const list = ['a', 'b', 'c', 'd'].map(x => v(x, 'mission:' + { a: 'sea', b: 'sea', c: 'tide', d: 'wind' }[x])), run = (...on) => list.map(x => on.includes(x.slug) ? { ...x, started: true } : x)
  const order = html => [...html.matchAll(/id="home-mission-(\w+)"/g)].map(m => m[1]).join(' '), kept = {}, home = (all, more = {}) => order(homeHTML(ready(all, 'a', more), undefined, true, false, '', [], kept))
  // The first list drawn is the order, however much of it was read by then.
  for (const more of [{ checking: true }, { omitted: 4 }, { partial: true }, {}]) {
    kept.kept = undefined
    assert.equal(home(run('d'), more), 'wind sea tide')
    for (const then of [{ checking: true }, { omitted: 4 }, {}]) assert.equal(home(run('c'), then), 'wind sea tide', 'it stays while Home is open')
    assert.equal(home([...run('c')].reverse()), 'wind sea tide', 'also when they are listed another way')
  }
  assert.equal(home([...run('c'), { ...v('e', 'mission:new'), started: true }]), 'wind sea tide new', 'one that came since goes last')
  kept.kept = undefined
  assert.equal(home(run('c')), 'tide sea wind')
})

test('Home lists each question once with one primary action, and the Voyage says who works on what now', () => {
  const html = homeHTML(ready([v('a', 'ship')], 'a', {
    decisions: [{ entry: 'd1', question: 'Keep <b>it</b>?', recommendation: 'Yes', waiting: 'owner', options: [], at: early }, { entry: 'd2', question: 'And this?', waiting: 'owner', options: [], at: early }],
    steps: [step('s1', 'running', { assignment: { entry: 'a1', holder, checks: [] } }), step('s2', 'running'), step('s3', 'done', { assignment: { entry: 'a3', holder, checks: [] } })],
  }))
  assert.equal(html.match(/data-open-sitting=/g).length, 2)
  assert.equal(html.match(/class="primary"/g).length, 1)
  assert.match(html, /Keep &lt;b&gt;it&lt;\/b&gt;\?/)
  assert.equal(html.match(/data-home-report/g).length, 1)
  assert.match(words(html), /Voyage a Waiting on you .*engineer · Claude · Step s1/)
  assert(!html.includes('Nothing needs you'))
})

test('a Voyage stands the same on its card and in Search', () => {
  const view = ready([v('a', 'ship', { started: true }), v('b', 'ship', { started: true, waiting: 2 }), v('c', 'ship', { started: true })], 'a')
  assert.deepEqual(view.voyages.map(r => voyageStands(view, r).word), ['Running', 'Waiting on you', 'Running'])
  const cards = [...homeHTML(view).matchAll(/data-voyage-state[^>]*>.*?<span( class="visually-hidden")?>([^<]+)<\/span><\/small>/gs)].map(m => [m[2], !m[1]])
  // Needs you above says in words what waits, so that card shows its lantern and keeps the words for VoiceOver.
  assert.deepEqual(cards, [['Running', true], ['Waiting on you', false], ['Running', true]])
  assert.equal(voyageStands({ ...view, lost: true }, view.voyages[1]).word, 'Running')
})

test('Home says what changed in another Voyage, what First mate never got, and that the records of it are missing', () => {
  const more = { changed: [{ n: 2, title: 'Count <them>' }, { n: 3, title: 'Tell them', outside: true }] }
  const view = ready([v('a', 'ship'), v('b', 'ship', { started: true, ...more })], 'a', { gone: { at: late, count: 5, of: [{ name: 'Fold <it>?', voyage: 'b' }, { name: 'Draw it', voyage: 'a' }] },
    unsent: [{ voyage: 'b', kind: 'return', name: 'Draw it', how: 'no' }, { voyage: 'a', kind: 'decision', name: 'Fold?', how: 'lost', outside: true }] })
  const html = homeHTML(view), said = words(html)
  assert.match(said, /^Needs you 5 Review step 2, Count &lt;them&gt; Voyage b · Changed after you accepted it Open Review step 3, Tell them Voyage b · Changed after it was accepted Open/)
  assert.match(said, /You sent back “Draw it” Voyage b · Not sent to First mate Open “Fold\?” was answered Voyage a · Marlotte can’t tell if First mate got this Open/)
  assert.match(said, /5 earlier answers may not have reached First mate “Fold &lt;it&gt;\?” in b · “Draw it” in a · 3 more This Mac has no record of what First mate was sent before [^<]+ Dismiss/)
  assert.equal(html.match(/data-home-needs.*?<\/section>/s)[0].match(/class="primary"/g).length, 1)
  assert.equal(voyageStands(view, view.voyages[1]).word, 'Waiting on you')
  // Nothing of it can be acted on from a stale read, and none of it is said with nothing to say.
  assert.doesNotMatch(words(homeHTML({ ...view, lost: 'unreachable' })), /Changed after/)
  assert.doesNotMatch(words(homeHTML(ready([v('a', 'ship'), v('b', 'ship')], 'a'))), /Needs you|Waiting on you|reached/)
})

test('Home names a Voyage it couldn’t check for finished work, and says nothing of one on its way', () => {
  const home = (rows, more) => { const v0 = ready([v('a', 'ship'), ...rows], 'a'); return words(homeHTML({ ...v0, ...more })) }
  const done = v('b', 'ship', { started: true, finished: [{ n: 3, title: 'Count <them>', by: 'engineer' }], changed: [{ n: 1, title: 'Tell them' }] })
  assert.match(home([done]), /^Needs you 2 Review step 1, Tell them Voyage b · Changed after you accepted it Open Review step 3, Count &lt;them&gt; Voyage b · Engineer handed it back Open/)
  const said = /check|othing (waits|needs)/
  assert.doesNotMatch(home([done]), said)
  const at = (unread, ...slugs) => slugs.map(s => v(s, 'ship', { unread }))
  assert.doesNotMatch(home([done, ...at('reading', 'c', 'd')]), said)
  assert.doesNotMatch(home(at('reading', 'c', 'd')), said)
  // With something listed and with nothing.
  assert.match(home([done, ...at('failed', 'c'), ...at('reading', 'd')]), /Marlotte couldn’t check “Voyage c” for finished work\./)
  assert.match(home(at('failed', 'b', 'c')), /^Marlotte couldn’t check “Voyage b” and “Voyage c” for finished work\./)
  // Where none can be read it is still one line.
  assert.match(home(at('failed', 'b', 'c', 'd', 'f')), /^Marlotte couldn’t check 4 other Voyages for finished work\./)
  assert.equal(home(at('slow', 'b', 'c'), { checking: true }).match(/Marlotte is still checking other Voyages for finished work\./g).length, 1)
  // What was found later stands below what already showed.
  const steps = rows => [...home(rows).matchAll(/Review step (\d)/g)].map(m => m[1]).join(''), at1 = (slug, n, place) => v(slug, 'ship', { finished: [{ n, title: 'T', by: 'engineer' }], place })
  assert.equal(steps([at1('b', 1, 3), at1('c', 2, 1), at1('d', 3, 2)]), '231')
  // One that is over has nothing to check, and a stale read claims nothing.
  assert.doesNotMatch(home([v('b', 'ship', { status: 'done', unread: 'failed', finished: done.finished })]), /check|Count/)
  assert.doesNotMatch(home([done, ...at('failed', 'c')], { lost: 'unreachable' }), /Count &lt;them|check/)
})

test('a finished quiz waits for nothing, and one with anything left for the owner is counted in its tab', () => {
  const quiz = (answer, told) => ({ id: 'q', told, ...(['no', 'not-sent'].includes(told) ? { unsent: true } : {}), questions: [{ entry: 've_q', question: 'When?', choices: [{ choice: 'Now', recommended: true }] }], answers: [answer] })
  const done = { pick: 0, words: '', state: 'recorded' }, waits = q => waitingIn(ready([v('a', 'ship')], 'a', { quiz: q })).some(w => w.key === 'quiz' && w.tab === 'questions')
  assert.equal(waits(quiz(done, 'sent')), false)
  // One on its way needs nothing more from the owner. Questions still shows it.
  assert.equal(waits(quiz({ ...done, state: 'waiting' })), false)
  for (const [answer, told] of [[null], [{ skipped: true }, 'sent'], [done, 'no'], [done, 'not-sent']]) assert.equal(waits(quiz(answer, told)), true, JSON.stringify([answer, told]))
})

test('more waiting than Home shows: it offers the rest by their full count', () => {
  const waiting = n => homeHTML(ready([v('a', 'ship'), ...Array.from({ length: n }, (_, i) => v('b' + i, 'ship', { waiting: 2 }))], 'a'))
  assert(!waiting(2).includes('data-needs-all'))
  // A low window shows two, so three can have more to show too.
  assert.match(waiting(3), /<button type="button" data-needs-all="3">Show all 6<\/button>/)
  assert.match(waiting(4), /<button type="button" data-needs-all="4">Show all 8<\/button>/)
  // It names how many rows there are, whatever they are, as a tall window hides none of three.
  const results = n => homeHTML(ready([v('a', 'ship'), ...Array.from({ length: n }, (_, i) => v('b' + i, 'ship', { finished: [{ n: 1, title: 'Print', by: 'engineer' }] }))], 'a'))
  assert.match(results(3), /data-needs-all="3">Show all 3</)
  assert.match(results(4), /data-needs-all="4">Show all 4</)
})

test('Home gives another Voyage its oldest question when read, and its count when not', () => {
  const other = more => homeHTML(ready([v('a', 'ship'), { ...v('b', 'ship'), waiting: 1, ...more }], 'a'))
  assert.match(words(other({})), /Voyage b 1 decision Open/)
  assert.match(other({}), /aria-describedby="need-ask-b"/)
  const html = other({ oldest: { question: 'Keep <b>it</b>?', recommendation: 'Yes <i>' } })
  assert.match(html, /Keep &lt;b&gt;it&lt;\/b&gt;\?/)
  assert.doesNotMatch(html, /Recommended:|Yes &lt;i&gt;/)
  assert.match(html, /id="need-voyage-b"[^>]*aria-describedby="need-ask-b"/)
  assert(!/data-open-sitting|Oldest:/.test(html))
  assert.match(words(other({ waiting: 3, oldest: { question: 'Which?' } })), /Oldest: Which\? Voyage b · 3 decisions Open/)
  assert(!other({ oldest: { question: 'Which?' } }).includes('Recommended'))
})

test('Home says a list not read or a lost Engine, and doesn\'t claim nothing is waiting', () => {
  for (const view of [null, { state: 'unreachable' }, ready([v('a', 'ship')], 'a', { lost: true })]) {
    const html = homeHTML(view)
    assert.match(html, /role="status"/)
    assert(!html.includes('Nothing needs you'))
  }
})

test('Home never says that nothing needs the owner: another Voyage may hold an acceptance it cannot count', () => {
  for (const ship of [false, true]) for (const sitting of [{}, undefined]) for (const b of [undefined, {}, { waiting: 0 }, { waiting: 1 }])
    assert.doesNotMatch(homeHTML(ready([v('a', 'ship'), ...(b ? [{ ...v('b', 'ship'), ...b }] : [])], 'a', { sitting }), undefined, !!sitting, ship), /Nothing needs you/)
})
