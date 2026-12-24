'use strict'
// Portable. Node only. The owner's notes and reports: what goes with one, and how the Engine comes to keep it.
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const test = require('node:test')
const { randomUUID } = require('node:crypto')
const { registerHooks } = require('node:module')
const { reports, history, scrub, sourceOf, partsIndex } = require('../reports.cjs')
const { reportStore } = require('../report-store.cjs')
const { reportsEngine } = require('./fakes/reports-engine.cjs')

const place = (more = {}) => ({ key: 'step:one:d2', kind: 'step', name: 'Resume after restart', quote: '', was: 'On hold', part: 'Open', path: 'button[data-open]', screen: 'Home',
  marks: [['data-route-step']], width: 1440, height: 900, theme: 'midnight', voyage: { title: 'Deliver messages', slug: 'one' }, ...more })
function make(t, engine = reportsEngine(), root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), ship = 'demo') {
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const store = reportStore({ native: engine.native, ship, hostDir: root, check() {}, submit: write => write(), stopped: () => false })
  const host = reports({ store, build: { version: '1', channel: 'test', commit: 'abc' }, log: history(), parts: { 'data-route-step': ['components/journal.ts:9'] }, engineHome: root, capture: async () => Buffer.from('picture') })
  return { engine, root, store, host, outbox: () => fs.existsSync(path.join(root, 'report-outbox-v1')) ? fs.readdirSync(path.join(root, 'report-outbox-v1')) : [] }
}

test('what looks like a secret is taken out, and ids are kept', () => {
  // Assembled here, so no scanner takes this file for a leak.
  for (const secret of ['sk-' + 'ant-abc123def456', 'gh' + 'p_abcdefghij0123456789', 'Bearer abcdef0123456789', 'password: hunter2', '"api_key":"x1"', 'TOKEN=abc',
    'https://me:pw@example.test/x', 'someone@example.test', 'a1'.repeat(20), 'eyJ' + 'hbGciOiJIUzI1NiJ9.e30.abc'])
    assert.match(scrub('before ' + secret + ' after'), /\[removed\]/, secret)
  assert.doesNotMatch(scrub('password: hunter2'), /hunter2/)
  for (const [said, shown] of [['Authorization: Token hunter2 then', 'Authorization: [removed] then'], ['-H "Authorization: hunter2"', '-H "Authorization: [removed]"'],
    ['Cookie: theme=dark; sid=hunter2\nnext', 'Cookie: [removed]\nnext'], ["-H 'Cookie: a=1; b=hunter2' x", "-H 'Cookie: [removed]' x"],
    ['curl -u me:hunter2 example', 'curl -u [removed] example'], ['curl --user "me:hunter2" example', 'curl --user "[removed]" example'],
    ['login --password hunter2 now', 'login --password [removed] now'], ["login --api-key 'hunter 2' now", 'login --api-key [removed] now'],
    [String.raw`{\"token\":\"hunter 2\",\"a\":1}`, String.raw`{\"token\":[removed],\"a\":1}`], [String.raw`"password":"a\"hunter2"`, '"password":[removed]']])
    assert.equal(scrub(said), shown)
  for (const kept of ['docker run -u 1000:1000 image', 'pick --token --verbose', 'sort -k 2'])
    assert.equal(scrub(kept), kept)
  for (const kept of ['req_01JABCDEFGHJKMNPQRSTVWXYZ0', '0b0f5f0e-6f8b-4a9d-9a52-0123456789ab', 'workspace/components/home-crew.ts:28', 'the token field is broken'])
    assert.equal(scrub(kept), kept)
  assert.equal(scrub(os.userInfo().homedir + '/x'), '~/x')
})

test('a note carries what the crew needs, and says it is saved only once the Engine has it', async t => {
  const { engine, host, outbox } = make(t), id = randomUUID()
  assert.equal(await host.picture({}, id), true)
  assert.deepEqual(await host.note({}, id, ' Why?\nIt waits. ', place()), { state: 'saved', number: 1, picture: true })
  const [kept] = engine.reports
  assert.equal(kept.note, 'Why?\nIt waits.')
  assert.deepEqual(kept.build, { version: '1', channel: 'test', commit: 'abc' })
  assert.deepEqual(kept.part, { id: 'button[data-open]', file: 'workspace/components/journal.ts', line: 9 })
  assert.deepEqual(kept.voyage, { id: 'one', title: 'Deliver messages' })
  assert.deepEqual(kept.attached, [{ kind: 'note', id }, { kind: 'screen', id: 'Home' }, { kind: 'step', id: 'step:one:d2', title: 'Resume after restart' }, { kind: 'ship', id: 'demo' },
    { kind: 'window', id: '1440x900', title: 'midnight' }, { kind: 'element', id: 'button[data-open]', title: 'Open' }, { kind: 'was', id: 'On hold' }])
  assert.deepEqual(outbox(), [])
  const { reports: [row] } = await host.list()
  assert.deepEqual([row.type, row.number, row.words, row.kind, row.key, row.name, row.was, row.part, row.path], ['note', 1, 'Why?\nIt waits.', 'step', 'step:one:d2', 'Resume after restart', 'On hold', 'Open', 'button[data-open]'])
  const one = await host.show({}, 1)
  assert.equal(one.picture, 'data:image/jpeg;base64,' + Buffer.from('picture').toString('base64'))
  assert.doesNotMatch(one.record, /"path"/)
  // Without a picture it is still saved.
  assert.deepEqual(await host.note({}, randomUUID(), 'Two', place()), { state: 'saved', number: 2, picture: false })
})

test('a comment on a Page goes with its paragraphs and the revision, and comes back with them', async t => {
  const { host, engine } = make(t), on = place({ kind: 'page', key: 'page:pg_1', quote: 'Rope Lamp oil', path: '' })
  assert.equal((await host.note({}, randomUUID(), 'Enough?', { ...on, blocks: ['pa_1', 'pa_2'], revision: '7' })).state, 'saved')
  assert.deepEqual(engine.reports[0].attached.filter(r => ['paragraph', 'revision'].includes(r.kind)), [{ kind: 'paragraph', id: 'pa_1' }, { kind: 'paragraph', id: 'pa_2' }, { kind: 'revision', id: '7' }])
  const [row] = (await host.list()).reports
  assert.deepEqual([row.blocks, row.quote], [['pa_1', 'pa_2'], 'Rope Lamp oil'])
  for (const bad of [{ blocks: 'pa_1' }, { blocks: Array(301).fill('pa_1') }, { blocks: ['a b'] }, { blocks: [{}] }, { revision: 'x' }]) assert.deepEqual(await host.note({}, randomUUID(), 'Bad', { ...on, ...bad }), { state: 'failed' }, JSON.stringify(bad).slice(0, 60))
})
test('a note on an area says where it was and what was in it, and comes back as it was left', async t => {
  const { engine, host } = make(t)
  const area = { box: { x: 12, y: 480, width: 366, height: 180 }, around: { x: 16, y: -20, width: 358, height: 900 }, inside: [{ name: 'Resume after restart', path: 'article[data-step="wake"]' }, { name: 'password: hunter2', path: 'article[data-step="review"]' }] }
  const on = place({ part: 'Plan', area })
  const drafted = { spot: { key: randomUUID(), words: 'Half', at: '2026-12-23T10:00:00Z', place: on } }
  assert.equal(host.keep({}, drafted), true)
  assert.deepEqual(host.drafts(), drafted)
  assert.equal((await host.note({}, randomUUID(), 'These two', on)).state, 'saved')
  assert.deepEqual(engine.reports[0].attached.filter(r => r.kind.startsWith('area')), [
    { kind: 'area', id: '366x180 at 12,480', title: 'The area he dragged across, in the window' }, { kind: 'area-on', id: '358x900 at 16,-20', title: 'Plan' },
    { kind: 'area-inside', id: 'article[data-step="wake"]', title: 'Resume after restart' }, { kind: 'area-inside', id: 'article[data-step="review"]', title: 'password: [removed]' }])
  const [row] = (await host.list()).reports
  assert.deepEqual(row.area, { ...area, inside: [area.inside[0], { ...area.inside[1], name: 'password: [removed]' }] })
  await host.note({}, randomUUID(), 'No area', place())
  assert.equal((await host.list()).reports[0].area, null)
  for (const bad of [null, {}, { ...area, box: { ...area.box, x: 1.5 } }, { ...area, box: { ...area.box, width: -1 } }, { ...area, inside: Array(13).fill(area.inside[0]) }, { ...area, inside: [{ name: 'x'.repeat(401), path: '' }] }])
    assert.deepEqual(await host.note({}, randomUUID(), 'Bad', place({ area: bad })), { state: 'failed' }, JSON.stringify(bad))
})

test('which answers he has seen is kept, and a count never goes down', t => {
  const first = make(t)
  assert.deepEqual(first.host.seen(), {})
  assert.equal(first.host.see({}, { 1: 2, 3: 1 }), true)
  assert.equal(first.host.see({}, { 1: 1, 4: 1 }), true)
  for (const bad of [null, [], { x: 1 }, { 1: 0 }, { 1: '2' }]) assert.equal(first.host.see({}, bad), false, JSON.stringify(bad))
  assert.deepEqual(make(t, first.engine, first.root).host.seen(), { 1: 2, 3: 1, 4: 1 })
})

test('a damaged record of what he has seen is put aside, and a fresh one is kept', t => {
  for (const early of [true, false]) {
    const { host, root, engine } = make(t), folder = path.join(root, 'report-seen-v1'), file = path.join(folder, 'drafts.json')
    assert.equal(host.see({}, { 1: 1 }), true)
    fs.writeFileSync(file, '{"seen":{"1":')
    if (early) assert.deepEqual(host.seen(), {})
    assert.equal(host.see({}, { 1: 2 }), true)
    assert.deepEqual(make(t, engine, root).host.seen(), { 1: 2 })
    const aside = fs.readdirSync(folder).filter(f => /^drafts-unread-\d+\.json$/.test(f))
    assert.deepEqual(aside.map(f => fs.readFileSync(path.join(folder, f), 'utf8')), ['{"seen":{"1":'])
  }
})

test('with no Engine a note is kept, said to be unsent, and sent once with the same key', async t => {
  const engine = reportsEngine(), first = make(t, engine), id = randomUUID()
  engine.off = true
  assert.equal((await first.host.note({}, id, 'Later', place())).state, 'waiting')
  const listed = await first.host.list()
  assert.deepEqual([listed.state, listed.reports.map(r => [r.number, r.words])], ['unavailable', [[null, 'Later']]])
  // The app starts again. The Engine is back, saves it, and its answer is lost.
  const { store, host, outbox } = make(t, engine, first.root)
  engine.off = false
  engine.lose = 'reply'
  await store.flush()
  assert.equal(outbox().length, 1)
  assert.deepEqual((await host.list()).reports.map(r => r.number), [1], 'shown once')
  assert.equal(await store.flush(), true)
  assert.deepEqual([outbox(), engine.reports.length], [[], 1])
})

test('a note on an unsaved Page waits for it, and goes with the Page’s own id', async t => {
  const { pages } = require('../pages-main.cjs'), { pagesEngine } = require('./fakes/pages-engine.cjs')
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), crew = reportsEngine(), engine = pagesEngine()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const open = () => {
    const common = { ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false }
    const writer = pages({ ...common, native: engine.native, placed: (draft, page) => store.placed(draft, page) }), store = reportStore({ ...common, native: crew.native, standing: writer.standing })
    return { writer, store, host: reports({ store, build: { version: '1' }, log: history(), capture: async () => null }) }
  }
  const draft = title => ({ id: randomUUID(), page: null, base: 0, title, parts: [{ key: 'draft:1', id: null, text: 'Ships wait.' }] })
  const on = d => place({ kind: 'page', key: 'page:' + d.id, name: d.title, quote: 'Ships wait.', part: '', path: '' }), refs = r => r.attached.find(x => x.kind === 'page').id
  let app = open()
  const one = draft('Harbor'), two = draft('Dropped'), three = draft('Never kept')
  // Before its first words are kept here, and after.
  assert.deepEqual(await app.host.note({}, randomUUID(), 'Which ships?', on(one)), { state: 'waiting', page: true, picture: false })
  app.writer.keep({}, one)
  await app.host.note({}, randomUUID(), 'And why?', on(one))
  app.writer.keep({}, two)
  await app.host.note({}, randomUUID(), 'On nothing', on(two))
  await app.host.note({}, randomUUID(), 'On less', on(three))
  await app.store.flush()
  assert.equal(crew.reports.length, 0)
  assert.deepEqual((await app.host.list()).reports.map(r => [r.number, r.page]), Array(4).fill([null, true]))
  // The app starts again. The draft that was never kept can't be saved any more, so its note goes as it is.
  app = open()
  await app.store.flush(true)
  assert.deepEqual(crew.reports.map(r => [r.note, refs(r)]), [['On less', 'page:' + three.id]])
  // The Engine is away for reports as the Page is saved: the note already has the Page's id.
  crew.off = true
  const { version } = await app.writer.save({}, one)
  await app.writer.discard({}, two.id)
  app = open()
  crew.off = false
  await app.store.flush(true)
  assert.deepEqual(crew.reports.slice(1).map(r => [r.note, refs(r)]).sort(), [['And why?', 'page:' + version.page], ['On nothing', 'page:' + two.id], ['Which ships?', 'page:' + version.page]])
  // A view that has not heard of the save yet.
  app = open()
  const late = draft('Late'), saved = await app.writer.save({}, late)
  assert.equal((await app.host.note({}, randomUUID(), 'Late', on(late))).state, 'saved')
  assert.equal(refs(crew.reports.at(-1)), 'page:' + saved.version.page)
  assert.deepEqual((await app.host.list()).reports.map(r => r.page), Array(5).fill(false))
})

test('a refused note is not kept as if it were waiting', async t => {
  const { engine, store, host, outbox } = make(t), id = randomUUID()
  engine.refuse = true
  assert.equal((await host.note({}, id, 'Too much', place())).state, 'refused')
  assert.deepEqual(outbox(), [])
  // One refused only later stays readable, and is not sent for ever.
  engine.off = true
  await host.note({}, id, 'Too much', place())
  engine.off = false
  await store.flush()
  engine.refuse = false
  await store.flush()
  assert.deepEqual([(await host.list()).reports.map(r => [r.words, r.refused]), engine.reports.length], [[['Too much', true]], 0])
})

test('how long resolved ones are kept is the Engine’s, and a lost change is not sent again', async t => {
  const { engine, host } = make(t)
  assert.deepEqual(await host.keeping(), { state: 'ok', age: 90, room: 2 * 1024 ** 3 })
  assert.deepEqual([await host.hold({}, 'age', 30), (await host.keeping()).age], [{ state: 'ok' }, 30])
  engine.lose = 'request'
  assert.deepEqual([await host.hold({}, 'room', 5), (await host.keeping()).room], [{ state: 'unknown' }, 2 * 1024 ** 3])
  for (const [what, value] of [['else', 5], ['age', 0], ['age', 1.5], ['age', '30']]) assert.deepEqual(await host.hold({}, what, value), { state: 'failed' })
  engine.resolves = false
  assert.equal('age' in await host.keeping(), false, 'this Engine deletes none for being resolved')
  engine.off = true
  assert.deepEqual([await host.keeping(), await host.hold({}, 'age', 30)], [{ state: 'unavailable' }, { state: 'unavailable' }])
  for (const name of ['reportKeeping', 'keepReports']) delete engine.native[name]
  assert.deepEqual([await host.keeping(), await host.hold({}, 'age', 30)], [{ state: 'unsupported' }, { state: 'unsupported' }])
})

test('the crew’s answers show on their reports, and each report is read from the Engine once', async t => {
  const { engine, store, host } = make(t)
  for (const words of ['One', 'Two', 'Three']) await host.note({}, randomUUID(), words, place())
  await engine.native.createReport(JSON.stringify({ note: 'From a terminal' }), 'cli')
  await engine.native.createReport(JSON.stringify({ note: 'Another Ship’s', attached: [{ kind: 'note', id: 'x' }, { kind: 'screen', id: 'Home' }, { kind: 'ship', id: 'other' }] }), 'other')
  assert.deepEqual((await host.list()).reports.map(r => [r.type, r.words]), [['report', 'From a terminal'], ['note', 'Three'], ['note', 'Two'], ['note', 'One']])
  const asked = engine.asked
  engine.answer(2, 'Fixed in build abc.')
  assert.equal(await store.hear(), true)
  assert.equal(await store.hear(), false)
  assert.deepEqual((await host.list()).reports.map(r => r.answers.map(a => a.text)), [[], [], ['Fixed in build abc.'], []])
  assert.equal(engine.asked, asked)
})

test('one the crew resolves or reopens is told of, with an answer or without', async t => {
  const { engine, store, host } = make(t)
  await host.note({}, randomUUID(), 'One', place())
  await host.list()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let told = 0
  const pass = async ms => { t.mock.timers.tick(ms); for (let i = 0; i < 20; i++) await new Promise(setImmediate) }
  t.after(store.watch(() => { told++ }))
  await pass(0)
  for (let i = 0; i < 6; i++) await pass(5000)
  assert.equal(told, 0, 'nothing has changed')
  for (const resolved of [true, false]) {
    engine.resolve(1, resolved, 'agent:first-mate')
    for (let i = 0; i < 3 && !told; i++) await pass(5000)
    assert.equal(told, 1)
    assert.equal(!!(await host.list()).reports[0].resolved, resolved)
    told = 0
  }
})

test('an issue holds what was shown, and leaves out what the owner left out', async t => {
  const { engine, root, host } = make(t)
  fs.writeFileSync(path.join(root, 'fleet.log'), 'line one\nsecret=abc123\n', { mode: 0o600 })
  let got = await host.start({}, place())
  assert.deepEqual(got.engine, ['line one', 'secret=[removed]'])
  assert.equal((await host.save({}, { id: got.id, words: '  ', without: [] })).state, 'failed')
  assert.equal((await host.save({}, { id: 'other', words: 'x', without: [] })).state, 'failed')
  assert.deepEqual(await host.save({}, { id: got.id, words: 'It broke. token=abc', without: ['engine', 'picture', 'part'] }), { state: 'saved', number: 1 })
  // One report for one gathering, however often it is pressed.
  assert.equal((await host.save({}, { id: got.id, words: 'again', without: [] })).state, 'failed')
  const [kept] = engine.reports
  assert.deepEqual([kept.note, kept.part, kept.attached.map(r => r.kind), kept.attachments.map(a => a.kind)], ['It broke. token=abc', null, ['issue', 'screen', 'ship', 'window'], []])
  got = await host.start({}, place())
  engine.refuse = true
  assert.equal((await host.save({}, { id: got.id, words: 'x', without: [] })).state, 'refused')
  engine.refuse = false
  assert.equal((await host.save({}, { id: got.id, words: 'x', without: [] })).number, 2)
  assert.deepEqual(engine.reports[1].attachments.map(a => a.kind), ['screenshot', 'fleet_log'])
  assert.deepEqual([engine.reports[1].part.file, engine.reports[1].part.line], ['workspace/components/journal.ts', 9])
  // The crew is told when there was no log to send.
  fs.unlinkSync(path.join(root, 'fleet.log'))
  got = await host.start({}, place())
  await host.save({}, { id: got.id, words: 'x', without: [] })
  assert.deepEqual(engine.reports.map(r => r.attached.some(a => a.kind === 'engine-log')), [false, false, true])
})

test('his words are never changed, and what the app collects still is', async t => {
  const { engine, root, host } = make(t), words = 'Shortcut key: Escape closes it\nmail someone@example.test'
  await host.note({}, randomUUID(), ' ' + words.replace('\n', '\r\n') + '\n', place({ quote: 'password: hunter2' }))
  assert.equal(engine.reports[0].note, words)
  assert.doesNotMatch(JSON.stringify(engine.reports[0].attached), /hunter2/)
  // One that waited for the Engine too.
  engine.off = true
  await host.note({}, randomUUID(), words, place())
  engine.off = false
  await make(t, engine, root).store.flush(true)
  assert.equal(engine.reports[1].note, words)
})

test('unsent words are there when the app opens again, and nothing but them is kept', async t => {
  const { host, root, engine } = make(t), file = path.join(root, 'report-drafts-v1/drafts.json')
  const all = { 'step:one:d2': { key: randomUUID(), words: 'Half', at: '2026-12-23T10:00:00Z', place: place() } }
  assert.deepEqual(host.drafts(), {})
  assert.equal(host.keep({}, all), true)
  assert.deepEqual(make(t, engine, root).host.drafts(), all)
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  for (const bad of [null, [], { a: 'x' }, { a: { ...all['step:one:d2'], more: 1 } }, { a: { ...all['step:one:d2'], words: 'x'.repeat(8001) } }, { a: { ...all['step:one:d2'], place: {} } }])
    assert.equal(host.keep({}, bad), false)
  assert.deepEqual(host.drafts(), all)
  // One that can't be read is an error, so the page never writes over it.
  fs.writeFileSync(file, '{')
  assert.throws(() => host.drafts())
  assert.equal(engine.reports.length, 0)
})

test('unsent words on a Page are on the Page it becomes, as it is saved and when the app opens again', async t => {
  const { pages } = require('../pages-main.cjs'), { pagesEngine } = require('./fakes/pages-engine.cjs')
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), crew = reportsEngine(), engine = pagesEngine(), told = []
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const open = () => {
    const common = { ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false }
    const writer = pages({ ...common, native: engine.native, placed: (draft, page) => store.placed(draft, page) }), store = reportStore({ ...common, native: crew.native, standing: writer.standing })
    return { writer, store, host: reports({ store, build: { version: '1' }, log: history(), capture: async () => null }) }
  }
  const draft = title => ({ id: randomUUID(), page: null, base: 0, title, parts: [{ key: 'draft:1', id: null, text: 'Ships wait.' }] })
  const ids = {}, half = (key, words) => ({ [key + '\nShips wait.\n']: { key: ids[words] ??= randomUUID(), words, at: '2026-12-23T10:00:00Z', place: place({ kind: 'page', key, name: 'Harbor', quote: 'Ships wait.', part: '', path: '' }) } })
  const one = draft('Harbor'), two = draft('Bar'), was = half('page:' + one.id, 'Half'), file = path.join(root, 'report-drafts-v1/drafts.json')
  let app = open()
  t.after(app.store.watch(() => told.push('changed')))
  app.writer.keep({}, one)
  assert.equal(app.host.keep({}, was), true)
  const { version } = await app.writer.save({}, one), now = half('page:' + version.page, 'Half')
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).drafts, now, 'in the same step')
  assert.ok(told.length)
  assert.deepEqual((await app.host.list()).moved, { [one.id]: version.page })
  // The window writes before it has heard.
  assert.equal(app.host.keep({}, was), true)
  assert.deepEqual(app.host.drafts(), now)
  assert.deepEqual(open().host.drafts(), now)
  // This Mac can't keep them as the Page is saved. The next opening finds where they belong.
  app.writer.keep({}, two)
  assert.equal(app.host.keep({}, half('page:' + two.id, 'Late')), true)
  const kept = fs.readFileSync(file)
  fs.chmodSync(path.dirname(file), 0o500)
  const other = await app.writer.save({}, two)
  assert.equal(other.state, 'saved')
  assert.deepEqual(fs.readFileSync(file), kept)
  fs.chmodSync(path.dirname(file), 0o700)
  app = open()
  assert.deepEqual(app.host.drafts(), half('page:' + other.version.page, 'Late'))
  assert.equal((await app.host.note({}, randomUUID(), 'Late', half('page:' + two.id, '')['page:' + two.id + '\nShips wait.\n'].place)).state, 'saved')
  // One on a Page that nobody can save any more does not wait for it.
  const gone = half('page:' + randomUUID(), 'Lost')
  fs.writeFileSync(file, JSON.stringify({ at: 1, drafts: gone }), { mode: 0o600 })
  app = open()
  assert.deepEqual(app.host.drafts(), gone)
  assert.equal((await app.host.note({}, randomUUID(), 'Lost', Object.values(gone)[0].place)).state, 'saved')
})

test('notes on a Page follow it when he left as it was saved, and when that save was a join', async t => {
  const { pages } = require('../pages-main.cjs'), { pagesEngine } = require('./fakes/pages-engine.cjs'), hooks = registerHooks({ resolve: (id, context, next) => next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
  const { joinDraft } = require('../../workspace/model/page-join.ts')
  hooks.deregister()
  for (const full of [false, true]) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), crew = reportsEngine(), engine = pagesEngine()
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const open = () => {
      const common = { ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false }
      const writer = pages({ ...common, native: engine.native, join: joinDraft, placed: (draft, page) => store.placed(draft, page) }), store = reportStore({ ...common, native: crew.native, standing: writer.standing })
      return { writer, store, host: reports({ store, build: { version: '1' }, log: history(), capture: async () => null }) }
    }
    let app = open()
    const draft = { id: randomUUID(), page: null, base: 0, title: 'Harbor', parts: [{ key: 'draft:1', id: null, text: 'Ships wait.' }, { key: 'draft:2', id: null, text: 'Lamps lit.' }] }
    const at = key => place({ kind: 'page', key, name: 'Harbor', quote: 'Ships wait.', part: '', path: '' }), id = randomUUID()
    const half = key => ({ [key + '\nShips wait.\n']: { key: id, words: 'Half', at: '2026-12-23T10:00:00Z', place: at(key) } })
    const folder = path.join(root, 'report-drafts-v1'), unsent = () => JSON.parse(fs.readFileSync(path.join(folder, 'drafts.json'))).drafts
    app.writer.keep({}, draft)
    assert.equal((await app.host.note({}, randomUUID(), 'Which?', at('page:' + draft.id))).state, 'waiting')
    app.host.keep({}, half('page:' + draft.id))
    // He writes on and leaves while it is being saved, so what he wrote is still a draft, now of the Page.
    engine.during = () => {
      engine.during = undefined
      app.writer.keep({}, { ...draft, parts: draft.parts.map((p, i) => i ? { ...p, text: 'Lamps lit at six.' } : p) })
      // This Mac may be unable to move the unsent words just then.
      if (full) fs.chmodSync(folder, 0o500)
    }
    const { version, state } = await app.writer.save({}, draft), key = 'page:' + version.page
    fs.chmodSync(folder, 0o700)
    assert.equal(state, 'saved')
    assert.deepEqual(unsent(), half(full ? 'page:' + draft.id : key))
    await app.store.flush()
    assert.equal(crew.reports[0].attached.find(a => a.kind === 'page').id, key)
    // First mate changes the other paragraph, so the next save is a join.
    engine.mate(version.page, p => ({ ...p, paragraphs: p.paragraphs.map((x, i) => i ? x : { ...x, text: 'Ships wait outside.' }) }))
    const met = await app.writer.save({}, app.writer.draft({}, draft.id).draft)
    assert.ok(met.joined, 'nothing for him to settle')
    assert.equal(app.writer.keep({}, met.joined, met.from.revision).state, 'kept')
    const last = await app.writer.save({}, met.joined)
    assert.deepEqual([last.state, last.version.paragraphs.map(p => p.text)], ['saved', ['Ships wait outside.', 'Lamps lit at six.']])
    assert.deepEqual(unsent(), half(key))
    assert.equal(app.writer.draft({}, draft.id).state, 'gone')
    app = open()
    assert.deepEqual(app.host.drafts(), half(key))
    assert.equal((await app.host.note({}, id, 'Half', at(key))).state, 'saved')
    assert.equal(crew.reports[1].attached.find(a => a.kind === 'page').id, key)
  }
})

test('notes on a draft left behind follow it when it is saved as the app opens again', async t => {
  const { pages } = require('../pages-main.cjs'), { pagesEngine } = require('./fakes/pages-engine.cjs')
  // Never saved, or saved by a run that could not move the notes and then stopped.
  for (const made of [false, true]) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), crew = reportsEngine(), engine = pagesEngine(), folder = path.join(root, 'report-drafts-v1')
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const open = () => {
      const common = { ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false }
      const writer = pages({ ...common, native: engine.native, placed: (draft, page) => store.placed(draft, page) }), store = reportStore({ ...common, native: crew.native, standing: writer.standing })
      return { writer, store, host: reports({ store, build: { version: '1' }, log: history(), capture: async () => null }) }
    }
    const draft = { id: randomUUID(), page: null, base: 0, title: 'Harbor', parts: [{ key: 'draft:1', id: null, text: 'Ships wait.' }] }, id = randomUUID()
    const at = key => place({ kind: 'page', key, name: 'Harbor', quote: 'Ships wait.', part: '', path: '' }), half = key => ({ [key + '\nShips wait.\n']: { key: id, words: 'Half', at: '2026-12-23T10:00:00Z', place: at(key) } })
    const unsent = () => JSON.parse(fs.readFileSync(path.join(folder, 'drafts.json'))).drafts
    let app = open()
    app.writer.keep({}, draft, undefined, true)
    assert.equal((await app.host.note({}, randomUUID(), 'Which?', at('page:' + draft.id))).state, 'waiting')
    app.host.keep({}, half('page:' + draft.id))
    if (made) {
      fs.chmodSync(folder, 0o500)
      await app.writer.save({}, draft)
      fs.chmodSync(folder, 0o700)
      assert.deepEqual(unsent(), half('page:' + draft.id))
    }
    // Opened again, it is saved before the window has asked for a single note. Then the app stops.
    app = open()
    const [left] = (await app.writer.list()).drafts
    if (made) assert.equal(left, undefined, 'the Page has all of it already')
    else {
      assert.deepEqual([left.id, left.his], [draft.id, true])
      assert.equal((await app.writer.save({}, app.writer.draft({}, draft.id).draft)).state, 'saved')
    }
    const key = 'page:' + [...engine.pages.keys()][0]
    assert.deepEqual([...engine.pages.values()].map(all => all.length), [1], 'saved once')
    assert.deepEqual([unsent(), (await app.writer.list()).drafts], [half(key), []])
    app = open()
    assert.deepEqual(app.host.drafts(), half(key))
    await app.store.flush(true)
    assert.deepEqual(crew.reports.map(r => [r.note, r.attached.find(a => a.kind === 'page').id]), [['Which?', key]])
  }
})

test('a draft stays while its notes can’t be moved to its Page, whatever asks for it to go', async t => {
  const { pages } = require('../pages-main.cjs'), { pagesEngine } = require('./fakes/pages-engine.cjs')
  for (const then of ['saved again', 'listed', 'opened again', 'opened again, the Engine away']) {
    const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), crew = reportsEngine(), engine = pagesEngine(), folder = path.join(root, 'report-drafts-v1')
    t.after(() => fs.rmSync(root, { recursive: true, force: true }))
    const open = () => {
      const common = { ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false }
      const writer = pages({ ...common, native: engine.native, placed: (draft, page) => store.placed(draft, page) }), store = reportStore({ ...common, native: crew.native, standing: writer.standing })
      return { writer, store, host: reports({ store, build: { version: '1' }, log: history(), capture: async () => null }) }
    }
    const draft = { id: randomUUID(), page: null, base: 0, title: 'Harbor', parts: [{ key: 'draft:1', id: null, text: 'Ships wait.' }] }, id = randomUUID()
    const at = key => place({ kind: 'page', key, name: 'Harbor', quote: 'Ships wait.', part: '', path: '' }), half = key => ({ [key + '\nShips wait.\n']: { key: id, words: 'Half', at: '2026-12-23T10:00:00Z', place: at(key) } })
    const unsent = () => JSON.parse(fs.readFileSync(path.join(folder, 'drafts.json'))).drafts, file = path.join(root, 'page-drafts-v1', draft.id + '.json')
    let app = open()
    app.writer.keep({}, draft, undefined, true)
    app.host.keep({}, half('page:' + draft.id))
    // The unsent words can't be written as the Page is saved, nor as the window tidies up after it.
    fs.chmodSync(folder, 0o500)
    const { version } = await app.writer.save({}, draft), key = 'page:' + version.page
    assert.equal((await app.writer.discard({}, draft.id)).state, 'failed', then)
    assert.equal((await app.writer.discard({}, draft.id, true)).state, 'failed')
    assert.equal(JSON.parse(fs.readFileSync(file)).draft.page, version.page)
    assert.deepEqual(unsent(), half('page:' + draft.id))
    if (then.startsWith('opened')) app = open()
    await app.writer.list()
    assert.ok(fs.existsSync(file), 'not yet')
    fs.chmodSync(folder, 0o700)
    if (then === 'saved again') {
      const kept = app.writer.draft({}, draft.id).draft
      assert.equal((await app.writer.save({}, { ...kept, title: 'Harbor watch' })).state, 'saved')
    } else {
      const { readPage } = engine.native
      if (then.endsWith('away')) {
        engine.native.readPage = async () => ({ state: 'unavailable' })
        await app.writer.list()
        assert.deepEqual([unsent(), fs.existsSync(file)], [half(key), true])
        engine.native.readPage = readPage
      }
      assert.deepEqual((await app.writer.list()).drafts, [])
    }
    assert.deepEqual([unsent(), fs.existsSync(file)], [half(key), false], then)
    // The window hasn't heard of the Page, and sends one more note on the draft.
    assert.equal((await app.host.note({}, randomUUID(), 'Late', at('page:' + draft.id))).state, 'saved')
    assert.equal(crew.reports.at(-1).attached.find(a => a.kind === 'page').id, key)
  }
})

test('a note sent as the window tidies up goes to the Page, not to the draft that went', async t => {
  const { pages } = require('../pages-main.cjs'), { pagesEngine } = require('./fakes/pages-engine.cjs')
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), crew = reportsEngine(), engine = pagesEngine()
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const common = { ship: 'demo', hostDir: root, check() {}, submit: write => write(), stopped: () => false }
  const writer = pages({ ...common, native: engine.native, placed: (draft, page) => store.placed(draft, page) }), store = reportStore({ ...common, native: crew.native, standing: writer.standing })
  const host = reports({ store, build: { version: '1' }, log: history(), capture: async () => null })
  const draft = { id: randomUUID(), page: null, base: 0, title: 'Harbor', parts: [{ key: 'draft:1', id: null, text: 'Ships wait.' }] }, on = place({ kind: 'page', key: 'page:' + draft.id, name: 'Harbor', quote: 'Ships wait.', part: '', path: '' })
  const sent = () => crew.reports.at(-1).attached.find(a => a.kind === 'page').id
  writer.keep({}, draft)
  const { version } = await writer.save({}, draft)
  assert.equal((await writer.discard({}, draft.id)).state, 'dropped')
  assert.equal((await host.note({}, randomUUID(), 'At once', on)).state, 'saved')
  assert.equal(sent(), 'page:' + version.page)
  // One that waited in its file goes there too.
  const key = randomUUID(), outbox = path.join(root, 'report-outbox-v1'), row = { ship: 'demo', key, at: 1, refused: false, draft: draft.id, input: { note: 'Later', attached: crew.reports[0].attached.map(a => a.kind === 'page' ? { ...a, id: 'page:' + draft.id } : a) } }
  fs.writeFileSync(path.join(outbox, key + '.json'), JSON.stringify(row), { mode: 0o600 })
  await store.flush()
  assert.deepEqual([crew.reports.length, sent()], [2, 'page:' + version.page])
})

test('unsent words are sent in one write, whatever their own file says and whenever the app stops', async t => {
  const engine = reportsEngine(), root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'reports-'))), file = path.join(root, 'report-drafts-v1/drafts.json')
  const key = randomUUID(), one = (words, id = key) => ({ a: { key: id, words, at: '2026-12-23T10:00:00Z', place: place() } }), outbox = path.join(root, 'report-outbox-v1')
  let { host } = make(t, engine, root)
  assert.deepEqual(host.drafts(), {})
  host.keep({}, one('First'))
  const before = fs.readFileSync(file)
  engine.lose = 'reply'
  assert.equal((await host.note({}, key, 'First', place())).state, 'waiting')
  assert.deepEqual(host.drafts(), {})
  // The window still has it, and what he typed since.
  assert.equal(host.keep({}, one('First')), true)
  assert.deepEqual(host.drafts(), {})
  host.keep({}, one('First and second'))
  const { key: next, words } = host.drafts().a
  assert.ok(next !== key && words === ' and second')
  // Stopped after the one write, before the draft's file was changed.
  fs.writeFileSync(file, before)
  assert.deepEqual(make(t, engine, root).host.drafts(), {})
  // The same, and what waits goes out before any window opens.
  fs.writeFileSync(file, before)
  let app = make(t, engine, root)
  assert.deepEqual((await app.host.list()).reports.map(r => r.words), ['First'])
  await app.store.flush(true)
  assert.deepEqual([engine.reports.length, fs.readdirSync(outbox), app.host.drafts()], [1, [], {}])
  // The draft's file can't be changed: the report's stays, and is settled later.
  const two = randomUUID()
  app.host.keep({}, one('Two', two))
  fs.chmodSync(path.dirname(file), 0o500)
  assert.equal((await app.host.note({}, two, 'Two', place())).state, 'saved')
  assert.equal(fs.readdirSync(outbox).length, 1)
  fs.chmodSync(path.dirname(file), 0o700)
  app = make(t, engine, root)
  assert.deepEqual(app.host.drafts(), {})
  await app.store.flush(true)
  assert.deepEqual([engine.reports.map(r => r.note), fs.readdirSync(outbox)], [['First', 'Two'], []])
  // A second press before the first was heard of sends nothing more.
  const three = randomUUID(), twice = await Promise.all([app.host.note({}, three, 'Three', place()), app.host.note({}, three, 'Three, changed', place())])
  assert.deepEqual(twice, [{ state: 'saved', number: 3, picture: false }, { state: 'saved', number: 3, picture: false, before: true, words: 'Three' }])
  // Refused, it is unsent again, and goes under the same key.
  const four = randomUUID()
  app.host.keep({}, one('Four', four))
  engine.refuse = true
  assert.equal((await app.host.note({}, four, 'Four', place())).state, 'refused')
  assert.deepEqual([app.host.drafts(), fs.readdirSync(outbox)], [one('Four', four), []])
  engine.refuse = false
  assert.equal((await app.host.note({}, four, 'Four', place())).state, 'saved')
  assert.deepEqual([app.host.drafts(), engine.reports.length], [{}, 4])
})

test('another Ship’s report is neither shown nor pictured', async t => {
  const { engine, host, store } = make(t)
  await engine.native.createReport(JSON.stringify({ note: 'Theirs', screenshot: { media_type: 'image/jpeg', data: 'eHg=' }, attached: [{ kind: 'ship', id: 'other' }] }), 'other')
  assert.deepEqual([await host.show({}, 1), await store.picture(1)], [{ state: 'failed' }, null])
  // Should the bridge not refuse it, this app still does.
  engine.ship = null
  assert.deepEqual([await host.show({}, 1), await store.picture(1), (await host.list()).reports], [{ state: 'failed' }, null, []])
})

test('a report is resolved and opened again once for each press, and an Engine without it offers neither', async t => {
  const { engine, host } = make(t)
  await host.note({}, randomUUID(), 'One', place())
  engine.lose = 'reply'
  assert.deepEqual(await host.resolve({}, 1, true), { state: 'ok', resolved: true })
  assert.equal(new Set(engine.keys).size, 1, 'a lost answer is asked again with the same key')
  let listed = await host.list()
  assert.deepEqual([listed.resolves, listed.reports[0].resolved], [true, { by: 'person:owner', at: '2026-12-23T10:30:00Z' }])
  assert.deepEqual(await host.resolve({}, 1, false), { state: 'ok', resolved: false })
  assert.equal((await host.list()).reports[0].resolved, null)
  assert.notEqual(engine.keys[0], engine.keys.at(-1))
  // First mate can too, and it shows though the report was read before.
  engine.resolve(1, true, 'agent:first-mate@demo')
  assert.equal((await host.list()).reports[0].resolved.by, 'agent:first-mate@demo')
  for (const bad of [[0, true], ['1', true], [1, 'yes']]) assert.equal((await host.resolve({}, ...bad)).state, 'failed')
  engine.off = true
  assert.equal((await host.resolve({}, 1, false)).state, 'unavailable')
  engine.off = false
  engine.resolves = false
  listed = await host.list()
  assert.deepEqual([listed.resolves, listed.reports[0].resolved], [false, null])
})

test('a bad note, a folder others can read, and a log that is a link are refused', async t => {
  const { host, root } = make(t)
  for (const bad of [null, place({ kind: 'secret' }), place({ key: '' }), place({ width: 0 }), place({ marks: 'x' }), place({ path: 'x'.repeat(1001) })])
    assert.equal((await host.note({}, randomUUID(), 'x', bad)).state, 'failed')
  for (const [id, words] of [['../x', 'x'], [randomUUID(), ' '], [randomUUID(), 'x'.repeat(8001)]]) assert.equal((await host.note({}, id, words, place())).state, 'failed')
  fs.mkdirSync(path.join(root, 'report-outbox-v1'), { mode: 0o755 })
  assert.equal((await host.note({}, randomUUID(), 'x', place())).state, 'failed')
  fs.symlinkSync('/etc/hosts', path.join(root, 'fleet.log'))
  assert.equal((await host.start({}, place())).engine, null)
})

test('a mark leads to the line that draws it, and a request keeps its outcome only', async () => {
  const parts = partsIndex([['components/a.ts', 'const x = root.querySelector("[data-row-x]")\nconst y = `<li data-row-x="${id}" class="one two">`\nel.dataset.other = ""']])
  assert.deepEqual(parts['data-row-x'], ['components/a.ts:2'])
  assert.deepEqual(parts['data-other'], ['components/a.ts:3'])
  assert.deepEqual(sourceOf(parts, [['data-row-x', '.two'], ['data-other']]), ['components/a.ts:2'])
  assert.deepEqual(sourceOf(parts, [['constructor']]), [])
  const log = history()
  assert.deepEqual(log.traced('pages-read', () => ({ state: 'ok', words: 'private words' })), { state: 'ok', words: 'private words' })
  await assert.rejects(log.traced('pages-save', async () => { throw Error('No. token=abc') }), /No/)
  assert.doesNotMatch(log.lines().join('\n'), /private words|abc/)
  assert.match(log.lines().join('\n'), /pages-read: ok[\s\S]*pages-save: failed/)
})
