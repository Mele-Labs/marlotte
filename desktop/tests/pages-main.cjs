'use strict'
// node --test desktop/tests/pages-main.cjs. The owner's Pages in trusted main: what is kept on
// this Mac, what is sent, and what a view is told when the answer is lost or refused.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const vm = require('node:vm')
const { join } = require('node:path')
const { randomUUID } = require('node:crypto')
const { pages } = require('../pages-main.cjs')
const { pagesEngine } = require('./fakes/pages-engine.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })
const { pageReader, search: find } = require('../../workspace/components/ship-search.ts')
const { joinDraft } = require('../../workspace/model/page-join.ts')
// Search, as the view reads it through the host.
const searching = host => pageReader({ list: () => host.list(), read: (page, revision) => host.page(null, page, revision), draft: id => host.draft(null, id) })

function setup(t, engine = pagesEngine()) {
  const hostDir = fs.mkdtempSync(join(os.tmpdir(), 'pages-main-'))
  fs.chmodSync(hostDir, 0o700)
  t.after(() => fs.rmSync(hostDir, { recursive: true }))
  const f = { engine, hostDir, stopped: false }
  // A second call is the same Mac after a restart.
  f.host = () => pages({ native: engine.native, ship: 'demo', hostDir, submit: write => write(),
    check() { if (f.revoked) throw Error('Scope changed') }, stopped: () => f.stopped, join: joinDraft })
  f.files = () => { try { return fs.readdirSync(join(hostDir, 'page-drafts-v1')) } catch { return [] } }
  f.saves = () => engine.calls.filter(c => c[0] === 'save')
  return f
}
const write = (title, ...texts) => ({ id: randomUUID(), page: null, base: 0, title,
  parts: texts.map((text, i) => ({ key: 'draft:' + (i + 1), id: null, text })) })
const from = (version, ...texts) => ({ id: randomUUID(), page: version.page, base: version.revision, title: version.title,
  parts: texts.map((text, i) => ({ key: version.paragraphs[i]?.id ?? 'draft:' + i, id: version.paragraphs[i]?.id ?? null, text })) })

test('no Pages when the native host has none', () => {
  assert.equal(pages({ native: { listPages() {}, readPage() {} } }), undefined)
})

test('a new Page is saved, listed, read and edited again, and leaves no draft', async t => {
  const f = setup(t), host = f.host()
  const saved = await host.save(null, write('Plan', 'One', 'Two'))
  assert.equal(saved.state, 'saved')
  assert.deepEqual(saved.keys, ['draft:1', 'draft:2'])
  assert.deepEqual(f.files(), [])
  const again = await f.host().save(null, from(saved.version, 'One', 'Two, again', 'Three'))
  assert.equal(again.version.revision, 2)
  assert.deepEqual(again.version.paragraphs.slice(0, 2).map(p => p.id), saved.version.paragraphs.map(p => p.id))
  const list = await f.host().list()
  assert.equal(list.state, 'ok')
  assert.deepEqual(list.pages.map(p => [p.title, p.revision]), [['Plan', 2]])
  assert.deepEqual(list.drafts, [])
})

test('the list follows every cursor and refuses one that comes round', async t => {
  const f = setup(t), host = f.host()
  for (let i = 0; i < 5; i++) f.engine.write('Page ' + i, 'x')
  assert.deepEqual((await host.list()).pages.map(p => p.title), ['Page 4', 'Page 3', 'Page 2', 'Page 1', 'Page 0'])
  const { listPages } = f.engine.native
  f.engine.native.listPages = () => listPages()
  assert.equal((await host.list()).state, 'unavailable')
})

test('a draft survives a restart, is never sent, and is found by its words', async t => {
  const f = setup(t)
  const draft = write('Private thought', 'Not ready')
  assert.deepEqual(f.host().keep(null, draft), { state: 'kept' })
  assert.equal(fs.statSync(join(f.hostDir, 'page-drafts-v1')).mode & 0o777, 0o700)
  assert.equal(fs.statSync(join(f.hostDir, 'page-drafts-v1', draft.id + '.json')).mode & 0o777, 0o600)
  const host = f.host()
  const list = await host.list()
  assert.deepEqual(list.drafts.map(d => [d.title, d.pending]), [['Private thought', false]])
  assert.deepEqual(host.draft(null, draft.id).draft, draft)
  const found = await searching(host)()
  assert.deepEqual([found.unread, find(found.rows, 'not ready').map(r => r.title)], [0, ['Private thought']])
  assert.deepEqual(f.saves(), [])
  assert.deepEqual(await host.discard(null, draft.id), { state: 'dropped' })
  assert.deepEqual(host.keep(null, draft), { state: 'stale' }, 'text sent before the discard brings nothing back')
  assert.deepEqual(f.files(), [])
})

for (const lose of ['request', 'reply']) {
  test(`a lost ${lose} is asked again after a restart under the same key, and saved once`, async t => {
    const f = setup(t), draft = write('Plan', 'One')
    f.engine.lose = lose
    const lost = await f.host().save(null, draft)
    assert.equal(lost.state, 'unknown')
    assert.equal(lost.pending, true)
    const host = f.host()
    assert.equal((await host.list()).drafts[0].pending, true)
    assert.deepEqual(await host.discard(null, draft.id), { state: 'held' })
    // Typed since. It is not what the first save sent, and it is not lost.
    const later = { ...draft, parts: [...draft.parts, { key: 'draft:2', id: null, text: 'Two' }] }
    assert.deepEqual(host.keep(null, later), { state: 'kept' })
    const saved = await host.save(null, later)
    assert.equal(saved.state, 'saved')
    assert.deepEqual(saved.version.paragraphs.map(p => p.text), ['One'])
    const [first, second] = f.saves()
    assert.deepEqual(second, first)
    assert.equal(f.engine.pages.size, 1)
    const kept = host.draft(null, draft.id)
    assert.equal(kept.pending, false)
    assert.deepEqual([kept.draft.page, kept.draft.base], [saved.version.page, 1])
    assert.deepEqual(kept.draft.parts.map(p => p.id), [saved.version.paragraphs[0].id, null])
    assert.equal((await host.save(null, kept.draft)).version.revision, 2)
    assert.equal(f.engine.pages.size, 1)
    assert.notEqual(f.saves()[2][2], first[2])
  })
}

test('text kept while a save is on its way stays a draft of the saved Page', async t => {
  const f = setup(t), host = f.host(), draft = write('Plan', 'One')
  const later = { ...draft, title: 'Plan B' }
  f.engine.during = () => assert.deepEqual(host.keep(null, later), { state: 'kept' })
  const { version } = await host.save(null, draft)
  const { draft: kept } = host.draft(null, draft.id)
  assert.deepEqual([kept.title, kept.page, kept.base], ['Plan B', version.page, 1])
  assert.deepEqual(host.keep(null, later), { state: 'stale' }, 'a view that has not heard cannot start a second Page')
})

test('a save that never left this Mac or was refused is not saved and can be changed', async t => {
  for (const [set, state, code] of [
    [e => { e.off = true }, 'unavailable'], [e => { e.old = true }, 'unsupported'], [() => {}, 'refused', 'too_large'],
  ]) {
    const f = setup(t), host = f.host(), draft = write('Plan', state === 'refused' ? 'x'.repeat(70000) : 'One')
    set(f.engine)
    const said = await host.save(null, draft)
    assert.deepEqual([said.state, said.code, said.pending], [state, code, false])
    assert.deepEqual(host.draft(null, draft.id).draft, draft)
    Object.assign(f.engine, { off: false, old: false })
    assert.equal((await host.save(null, { ...draft, parts: [{ ...draft.parts[0], text: 'Short' }] })).state, 'saved')
    assert.equal(f.engine.pages.size, 1)
  }
})

test('an unconfirmed save stays unconfirmed while the Engine is away', async t => {
  const f = setup(t), host = f.host(), draft = write('Plan', 'One')
  f.engine.lose = 'reply'
  await host.save(null, draft)
  f.engine.off = true
  assert.equal((await host.save(null, draft)).pending, true)
  Object.assign(f.engine, { off: false, old: true })
  assert.equal((await host.save(null, draft)).pending, true)
  f.engine.old = false
  assert.equal((await host.save(null, draft)).state, 'saved')
  assert.equal(f.engine.pages.size, 1)
  assert.equal(new Set(f.saves().map(c => c[2])).size, 1)
})

// A draft of a Page the Engine no longer has, refused once, and that draft as a new Page.
async function orphan(f, host = f.host()) {
  const { version } = await host.save(null, write('Plan', 'One', 'Two'))
  f.engine.pages.clear()
  const draft = from(version, 'One', 'Two, again')
  assert.deepEqual([(await host.save(null, draft)).code, host.draft(null, draft.id).draft], ['not_found', draft])
  f.engine.calls.length = 0
  return { host, draft, fresh: { ...draft, page: null, base: 0, parts: draft.parts.map(p => ({ ...p, id: null })) } }
}
const made = f => [...f.engine.pages.values()].map(all => [all.length, all.at(-1).version.title, ...all.at(-1).version.paragraphs.map(p => p.text)])

test('a draft whose Page is gone is saved as one new Page, and is there until that is confirmed', async t => {
  const f = setup(t), { host, draft, fresh } = await orphan(f)
  f.engine.during = () => assert.equal(host.draft(null, draft.id).pending, true, 'on this Mac before it is sent')
  const both = await Promise.all([host.save(null, fresh), host.save(null, fresh)])
  assert.deepEqual(both.map(said => said.state), ['saved', 'unsent'], 'a double press sends one')
  assert.deepEqual(made(f), [[1, 'Plan', 'One', 'Two, again']])
  assert.deepEqual(f.files(), [])
  assert.equal((await host.save(null, fresh)).state, 'stale', 'nor does a press that has not heard')
  assert.equal(f.saves().length, 1)
})

for (const lose of ['request', 'reply']) {
  test(`a new Page for that draft survives a lost ${lose} and a restart, once`, async t => {
    const f = setup(t), { host, draft, fresh } = await orphan(f)
    f.engine.lose = lose
    assert.equal((await host.save(null, fresh)).state, 'unknown')
    assert.deepEqual(await host.discard(null, draft.id), { state: 'held' })
    const again = f.host(), kept = again.draft(null, draft.id)
    assert.deepEqual([kept.pending, kept.draft], [true, fresh])
    const later = { ...fresh, title: 'Plan B' }
    assert.equal((await again.save(null, later)).state, 'saved')
    assert.deepEqual(f.saves()[1], f.saves()[0], 'the same change under the same key')
    assert.deepEqual(made(f), [[1, 'Plan', 'One', 'Two, again']])
    const left = again.draft(null, draft.id).draft
    assert.deepEqual([left.title, left.base], ['Plan B', 1], 'words typed since are a draft of the new Page')
  })
}

test('only the refusal that the Page is gone lets its draft become a new Page', async t => {
  const f = setup(t), host = f.host()
  const { version } = await host.save(null, write('Plan', 'One'))
  const draft = from(version, 'One, again'), fresh = { ...draft, page: null, base: 0, parts: draft.parts.map(p => ({ ...p, id: null })) }
  const never = async why => {
    assert.equal((await host.save(null, fresh)).state, 'stale', why)
    assert.equal(host.keep(null, fresh).state, 'stale', why)
    assert.deepEqual(host.draft(null, draft.id).draft, draft, why)
  }
  host.keep(null, draft)
  await never('never asked')
  f.engine.off = true; await host.save(null, draft); await never('unreachable')
  f.engine.off = false; f.engine.old = true; await host.save(null, draft); await never('too old')
  f.engine.old = false
  const long = { ...draft, parts: [{ ...draft.parts[0], text: 'x'.repeat(70000) }] }
  assert.equal((await host.save(null, long)).code, 'too_large'); host.keep(null, draft); await never('too long')
  f.engine.lose = 'request'; await host.save(null, draft); await never('not confirmed')
  // The Page is back by the time it is asked again.
  const { pages } = f.engine, all = [...pages]
  pages.clear(); assert.equal((await host.save(null, draft)).code, 'not_found')
  for (const [id, was] of all) pages.set(id, was)
  assert.equal((await host.save(null, draft)).version.revision, 2)
  assert.equal((await host.save(null, fresh)).state, 'stale', 'it was saved after all')
  assert.equal(pages.size, 1)
})

// A saved Page with a draft on it, which the Engine may since have lost.
async function drafted(f) {
  const { version } = await f.host().save(null, write('Plan', 'One'))
  const draft = from(version, 'One, again'), host = f.host()
  host.keep(null, draft)
  return { host, version, draft }
}

test('a draft is discarded only for a saved version just read, which comes with the answer', async t => {
  const f = setup(t), { host, version, draft } = await drafted(f)
  f.engine.edit(version.page, 'Plan', 'One, saved elsewhere')
  const said = await host.discard(null, draft.id)
  assert.deepEqual([said.state, said.version?.revision, said.version?.paragraphs[0].text], ['dropped', 2, 'One, saved elsewhere'])
  assert.deepEqual(f.files(), [])
})

for (const [why, lose, answer] of [
  ['gone', e => e.pages.clear(), { state: 'refused', code: 'not_found' }],
  ['out of reach', e => { e.off = true }, { state: 'unavailable' }],
  ['behind an Engine too old', e => { e.old = true }, { state: 'unsupported' }],
  ['unreadable', e => { e.native.readPage = async () => ({ state: 'ok', version: {} }) }, { state: 'unavailable' }],
]) test(`a draft whose saved version is ${why} stays until the owner discards it knowing that`, async t => {
  const f = setup(t), { host, draft } = await drafted(f)
  lose(f.engine)
  assert.deepEqual(await host.discard(null, draft.id), answer)
  assert.deepEqual(f.host().draft(null, draft.id).draft, draft)
  assert.deepEqual(await host.discard(null, draft.id, true), { state: 'dropped' })
  assert.deepEqual(f.files(), [])
})

test('text kept or sent while the saved version is read is not discarded', async t => {
  const f = setup(t), { host, draft } = await drafted(f), { readPage } = f.engine.native
  const later = { ...draft, title: 'Plan B' }
  f.engine.native.readPage = (...args) => { host.keep(null, later); return readPage(...args) }
  assert.deepEqual(await host.discard(null, draft.id), { state: 'held' })
  assert.deepEqual(host.draft(null, draft.id).draft, later)
  f.engine.native.readPage = async (...args) => { f.engine.native.readPage = readPage; f.engine.lose = 'reply'; await host.save(null, later); return readPage(...args) }
  assert.deepEqual(await host.discard(null, draft.id), { state: 'held' })
  assert.equal(host.draft(null, draft.id).pending, true)
})

test('a Page found gone by a discard can be saved as a new one', async t => {
  const f = setup(t), { host, draft } = await drafted(f)
  f.engine.pages.clear()
  await host.discard(null, draft.id)
  assert.equal((await host.save(null, { ...draft, page: null, base: 0, parts: draft.parts.map(p => ({ ...p, id: null })) })).state, 'saved')
  assert.deepEqual(made(f), [[1, 'Plan', 'One, again']])
})

for (const [why, lose, answer] of [
  ['gone', e => e.pages.clear(), { state: 'refused', code: 'not_found' }],
  ['out of reach', e => { e.off = true }, { state: 'unavailable' }],
  ['behind an Engine too old', e => { e.old = true }, { state: 'unsupported' }],
]) test(`choosing a saved version that is ${why} loses neither text`, async t => {
  const f = setup(t), { host, version, draft } = await drafted(f)
  f.engine.edit(version.page, 'Plan', 'Theirs')
  assert.equal((await host.save(null, draft)).state, 'conflict')
  lose(f.engine)
  assert.deepEqual(await host.useSaved(null, draft), answer)
  const { drafts } = await host.list(), held = drafts.map(d => host.draft(null, d.id))
  assert.deepEqual(host.draft(null, draft.id).draft, draft)
  if (why === 'gone') assert.deepEqual(held.map(h => [h.draft.title, h.draft.parts[0].text, h.conflict]).sort(), [['Plan (other version)', 'Theirs', null], ['Plan', 'One, again', null]])
  else assert.deepEqual(held.map(h => h.conflict?.paragraphs[0].text), ['Theirs'])
})

test('the saved version chosen is the one the Engine has now', async t => {
  const f = setup(t), { host, version, draft } = await drafted(f)
  f.engine.edit(version.page, 'Plan', 'Theirs')
  await host.save(null, draft)
  f.engine.edit(version.page, 'Plan', 'Theirs, later')
  assert.equal((await host.useSaved(null, draft)).version.paragraphs[0].text, 'Theirs, later')
})

const asNew = draft => ({ ...draft, page: null, base: 0, parts: draft.parts.map(p => ({ ...p, id: null })) })
test('a Page is gone only by the last answer to a save of it', async t => {
  const f = setup(t), { host, version, draft } = await drafted(f), was = f.engine.pages.get(version.page)
  f.engine.pages.clear()
  assert.equal((await host.save(null, draft)).code, 'not_found')
  f.engine.pages.set(version.page, was); f.engine.off = true
  assert.equal((await host.save(null, draft)).state, 'unavailable')
  f.engine.off = false
  assert.equal((await host.save(null, asNew(draft))).state, 'stale')
  assert.deepEqual([f.engine.pages.size, host.draft(null, draft.id).draft], [1, draft])
})

// A draft from the third revision, on an Engine put back to a copy that has only the first.
async function putBack(f) {
  const { version } = await f.host().save(null, write('Plan', 'One'))
  f.engine.edit(version.page, 'Plan', 'Two'); f.engine.edit(version.page, 'Plan', 'Three')
  const host = f.host(), draft = from((await host.page(null, version.page)).version, 'Three, again')
  host.keep(null, draft)
  f.engine.putBack(version.page, 1)
  return { host, version, draft }
}
const texts = async host => (await host.list()).drafts.map(d => host.draft(null, d.id).draft).map(d => d.title + ': ' + d.parts[0].text).sort()

test('a Page the Engine has only an earlier version of is not gone, and the owner chooses', async t => {
  for (const mine of [true, false]) {
    const f = setup(t, pagesEngine()), { host, version, draft } = await putBack(f)
    const said = await host.save(null, draft)
    assert.deepEqual([said.state, said.pending, said.current.revision], ['conflict', false, 1])
    assert.deepEqual([host.draft(null, draft.id).draft, f.host().draft(null, draft.id).conflict], [draft, version])
    assert.equal((await host.save(null, asNew(draft))).state, 'stale', 'no second Page')
    assert.equal((await host.save(null, draft)).state, 'conflict', 'nor is anything sent without a choice')
    assert.deepEqual([f.saves().length, f.engine.pages.get(version.page).length], [2, 1])
    if (mine) {
      const { version: now } = await host.save(null, draft, true)
      assert.deepEqual([now.page, now.revision, now.paragraphs[0].text], [version.page, 2, 'Three, again'])
      assert.deepEqual(await texts(host), ['Plan (other version): One'])
    } else {
      assert.deepEqual(await host.useSaved(null, draft), { state: 'ok', version })
      assert.deepEqual(await texts(host), ['Plan (other version): Three, again'])
    }
    assert.equal(f.engine.pages.size, 1)
  }
})

test('an unconfirmed save the Engine has since lost the start of comes to the same choice', async t => {
  const f = setup(t), { host, draft } = await putBack(f)
  f.engine.lose = 'request'
  assert.equal((await host.save(null, draft)).pending, true)
  const said = await host.save(null, draft)
  assert.deepEqual([said.state, said.pending, f.host().draft(null, draft.id).pending], ['conflict', false, false])
})

for (const [why, answer, told] of [
  ['the Engine is away', { state: 'unavailable' }, { state: 'unavailable' }],
  ['it is too old', { state: 'unsupported' }, { state: 'unsupported' }],
  ['it refuses', { state: 'refused', code: 'refused' }, { state: 'refused', code: 'refused' }],
  ['the answer makes no sense', { state: 'ok', version: {} }, { state: 'unavailable' }],
]) test(`a missing revision does not mean the Page is gone when ${why}`, async t => {
  const f = setup(t), { host, draft } = await putBack(f)
  f.engine.native.readPage = async () => answer
  const { draft: at, ...said } = await host.save(null, draft)
  assert.deepEqual([said, at], [{ ...told, pending: false }, draft])
  assert.equal((await host.save(null, asNew(draft))).state, 'stale')
  assert.deepEqual([f.engine.pages.size, host.draft(null, draft.id).draft], [1, draft])
})

test('a draft is discarded for an earlier version only when the owner was shown that one', async t => {
  const f = setup(t), { host, version, draft } = await putBack(f)
  for (const agreed of [undefined, 3, false, '1']) assert.deepEqual(await host.discard(null, draft.id, agreed), { state: 'earlier', version })
  assert.deepEqual(host.draft(null, draft.id).draft, draft)
  assert.deepEqual(await host.discard(null, draft.id, 1), { state: 'dropped', version })
  assert.deepEqual(f.files(), [])
})

test('an earlier version than the one shown is not taken in its place', async t => {
  const f = setup(t), { host, version, draft } = await drafted(f)
  f.engine.edit(version.page, 'Plan', 'Theirs')
  await host.save(null, draft)
  f.engine.putBack(version.page, 1)
  assert.deepEqual(await host.useSaved(null, draft), { state: 'earlier', version })
  assert.deepEqual([host.draft(null, draft.id).draft, host.draft(null, draft.id).conflict], [draft, version])
  assert.deepEqual(await texts(host), ['Plan (other version): Theirs', 'Plan: One, again'])
})

// A draft from the first revision, shown "Theirs" at the second, on an Engine then put back to
// the first and saved to again: `later` are the texts it has had since.
async function replaced(f, ...later) {
  const at = await drafted(f), { host, version, draft } = at
  f.engine.edit(version.page, 'Plan', 'Theirs')
  assert.equal((await host.save(null, draft)).state, 'conflict')
  f.engine.putBack(version.page, 1)
  for (const words of later) f.engine.edit(version.page, 'Plan', words)
  return { ...at, now: f.engine.pages.get(version.page).at(-1).version }
}
for (const later of [['Different'], ['Different', 'Different again']])
  test(`a version replaced under ${later.length > 1 ? 'a higher' : 'the same'} number is not taken in place of the one shown`, async t => {
    const f = setup(t), { host, draft, now } = await replaced(f, ...later)
    assert.deepEqual(await host.useSaved(null, draft), { state: 'earlier', version: now })
    assert.deepEqual([host.draft(null, draft.id).draft, f.host().draft(null, draft.id).conflict], [draft, now])
    assert.deepEqual(await texts(host), ['Plan (other version): Theirs', 'Plan: One, again'])
    assert.deepEqual(await host.useSaved(null, draft), { state: 'ok', version: now }, 'the owner has now been shown this one')
    assert.deepEqual(await texts(host), ['Plan (other version): One, again', 'Plan (other version): Theirs'])
  })

for (const answer of [{ state: 'unavailable' }, { state: 'unsupported' }, { state: 'refused', code: 'refused' }])
  test(`when the version shown can’t be looked up (${answer.state}), nothing changes`, async t => {
    const f = setup(t), { host, draft } = await replaced(f, 'Different', 'Different again'), { readPage } = f.engine.native
    const { draft: was, conflict } = host.draft(null, draft.id)
    f.engine.native.readPage = async (page, at) => at ? answer : readPage(page)
    assert.deepEqual(await host.useSaved(null, draft), answer)
    const { draft: is, conflict: still } = host.draft(null, draft.id)
    assert.deepEqual([is, still, await texts(host)], [was, conflict, ['Plan: One, again']])
  })

test('a version the owner was never shown is not saved over', async t => {
  const f = setup(t), { host, version, draft, now } = await replaced(f, 'Different'), sent = f.saves().length
  const said = await host.save(null, draft, true)
  assert.deepEqual([said.state, said.pending, said.current, f.saves().length], ['conflict', false, now, sent])
  assert.deepEqual([host.draft(null, draft.id).draft, host.draft(null, draft.id).conflict], [draft, now])
  assert.deepEqual(await texts(host), ['Plan (other version): Theirs', 'Plan: One, again'])
  assert.equal((await host.save(null, draft, true)).version.revision, 3)
  assert.deepEqual(f.engine.pages.get(version.page).map(p => p.version.paragraphs[0].text), ['One', 'Different', 'One, again'])
  assert.deepEqual(await texts(host), ['Plan (other version): Different', 'Plan (other version): Theirs'])
})

test('a choice met by an older version keeps the revision the draft began from', async t => {
  const f = setup(t, pagesEngine()), { host, version, draft } = await drafted(f)
  f.engine.edit(version.page, 'Plan', 'Theirs')
  await host.save(null, draft)
  f.engine.putBack(version.page, 1)
  const sent = f.saves().length, said = await host.save(null, draft, true)
  assert.deepEqual([said.state, said.pending, said.current.revision, f.saves().length], ['conflict', false, 1, sent])
  assert.equal(host.draft(null, draft.id).draft.base, draft.base)
  assert.deepEqual(await texts(host), ['Plan (other version): Theirs', 'Plan: One, again'])
})

test('text kept while a choice is looked up survives it', async t => {
  for (const choose of ['useSaved', 'save']) {
    const f = setup(t, pagesEngine()), { host, version, draft } = await drafted(f), later = { ...draft, title: 'Plan B' }
    f.engine.edit(version.page, 'Plan', 'Theirs')
    await host.save(null, draft)
    f.engine.reading = () => { host.keep(null, later) }
    assert.equal((await host[choose](null, draft, true)).state, choose === 'save' ? 'unsent' : 'failed')
    f.engine.reading = undefined
    assert.deepEqual([host.draft(null, draft.id).draft, host.draft(null, draft.id).conflict?.revision], [later, 2], choose)
    assert.deepEqual(await texts(host), ['Plan B: One, again'])
  }
})

// Two writes in one millisecond leave a file that reads the same, so the file alone can't tell.
test('a draft is not discarded while its save is still looking for the Page', async t => {
  const f = setup(t), { host, draft } = await putBack(f), waits = []
  t.mock.method(Date, 'now', () => 1)
  host.keep(null, draft)
  f.engine.reading = () => new Promise(go => waits.push(go))
  const dropping = host.discard(null, draft.id, 1), saving = host.save(null, draft)
  while (waits.length < 2) await new Promise(setImmediate)
  waits[0]()
  assert.deepEqual(await dropping, { state: 'held' })
  waits[1]()
  assert.equal((await saving).state, 'conflict')
  assert.deepEqual(host.draft(null, draft.id).draft, draft)
})

test('a draft with two versions to choose from is not discarded', async t => {
  const f = setup(t), { host, version, draft } = await drafted(f)
  f.engine.edit(version.page, 'Plan', 'Theirs')
  await host.save(null, draft)
  for (const agreed of [undefined, 1, 2, true]) assert.deepEqual(await host.discard(null, draft.id, agreed), { state: 'held' })
  assert.equal(host.draft(null, draft.id).conflict?.revision, 2)
})

test('a Page that came back is not made a second time', async t => {
  const f = setup(t), { host, version, draft } = await drafted(f), was = f.engine.pages.get(version.page)
  f.engine.pages.clear()
  assert.equal((await host.save(null, draft)).code, 'not_found')
  f.engine.pages.set(version.page, was)
  assert.equal((await host.page(null, version.page)).state, 'ok')
  const { state, draft: stands } = await host.save(null, { ...asNew(draft), title: 'Plan B' })
  assert.deepEqual([state, stands, f.engine.pages.size], ['stale', draft, 1], 'and the view is told where its draft stands')
  assert.equal((await host.save(null, { ...draft, title: 'Plan B' })).version.revision, 2)
})

test('a choice pressed again after a failed write adds no second copy', async t => {
  for (const [kind, lose, choose] of [
    ['saved', () => {}, 'useSaved'],
    ['gone', e => e.pages.clear(), 'useSaved'],
    ['earlier', (e, page) => e.putBack(page, 1), 'useSaved'],
    ['mine', () => {}, 'save'],
  ]) for (let at = 1; at <= 4; at++) {
    const f = setup(t, pagesEngine()), { host, version, draft } = await drafted(f)
    f.engine.edit(version.page, 'Plan', 'Theirs')
    await host.save(null, draft)
    lose(f.engine, version.page)
    let writes = 0
    const { renameSync, unlinkSync } = fs, failing = real => (...args) => { if (++writes === at) throw Error('disk'); return real(...args) }
    fs.renameSync = failing(renameSync)
    fs.unlinkSync = path => (path.endsWith('.json') ? failing(unlinkSync) : unlinkSync)(path)
    try { await host[choose](null, draft, true) } finally { Object.assign(fs, { renameSync, unlinkSync }) }
    await host[choose](null, host.draft(null, draft.id).draft ?? draft, true)
    const left = await texts(host)
    assert.equal(new Set(left).size, left.length, `${kind}, write ${at}: ${left}`)
    assert.ok(kind === 'mine' || left.some(x => x.endsWith('One, again')), `${kind}, write ${at}: ${left}`)
    assert.ok(kind === 'saved' || left.some(x => x.endsWith('Theirs')), `${kind}, write ${at}: ${left}`)
  }
})

test('a new Page that could not be sent or kept loses nothing', async t => {
  const f = setup(t), { host, draft, fresh } = await orphan(f)
  f.revoked = true
  assert.equal((await host.save(null, fresh)).state, 'unkept')
  f.revoked = false
  assert.deepEqual([host.draft(null, draft.id).draft, f.saves()], [draft, []])
  f.engine.off = true
  assert.equal((await host.save(null, fresh)).state, 'unavailable')
  f.engine.off = false
  assert.deepEqual(f.host().draft(null, draft.id).draft, fresh)
  assert.equal((await host.save(null, fresh)).state, 'saved')
  assert.equal(f.engine.pages.size, 1)
  const other = await orphan(f)
  assert.deepEqual(await other.host.discard(null, other.draft.id, true), { state: 'dropped' })
  assert.equal(other.host.keep(null, other.fresh).state, 'stale', 'nor does a discarded draft come back')
})

test('two windows: the second is told of the conflict and either choice keeps the other text', async t => {
  for (const mine of [true, false]) {
    const f = setup(t), one = f.host(), two = f.host()
    const { version } = await one.save(null, write('Plan', 'One'))
    await one.save(null, from(version, 'Theirs', 'And more'))
    const draft = from(version, 'Mine')
    const met = await two.save(null, draft)
    assert.equal(met.state, 'conflict')
    assert.equal(met.current.paragraphs[0].text, 'Theirs')
    assert.equal(f.engine.pages.get(version.page).length, 2, 'nothing was saved')
    // The choice outlives the window, and a plain save does not make it.
    const host = f.host()
    assert.deepEqual(host.draft(null, draft.id).conflict, met.current)
    assert.equal((await host.save(null, draft)).state, 'conflict')
    if (mine) {
      const saved = await host.save(null, draft, true)
      assert.equal(saved.state, 'saved')
      assert.equal(saved.version.revision, 3)
      assert.deepEqual(saved.version.paragraphs.map(p => p.text), ['Mine'])
    } else {
      assert.deepEqual(await host.useSaved(null, draft), { state: 'ok', version: met.current })
      assert.equal(f.engine.pages.get(version.page).length, 2)
    }
    const { drafts } = await host.list()
    assert.deepEqual(drafts.map(d => [d.title, d.page, d.conflict]), [['Plan (other version)', null, false]])
    assert.deepEqual(host.draft(null, drafts[0].id).draft.parts.map(p => p.text), mine ? ['Theirs', 'And more'] : ['Mine'])
  }
})

test('a conflict settles a save that was in doubt', async t => {
  const f = setup(t), host = f.host(), page = f.engine.write('Plan', 'One')
  const draft = from((await host.page(null, page)).version, 'Mine')
  f.engine.lose = 'request'
  assert.deepEqual((({ state, pending }) => [state, pending])(await host.save(null, draft)), ['unknown', true])
  f.engine.edit(page, 'Plan', 'Theirs')
  for (const again of [1, 2]) {
    const met = await host.save(null, draft)
    assert.deepEqual([met.state, met.pending], ['conflict', false], 'reply ' + again)
  }
  const after = f.host(), { drafts: [row] } = await after.list(), kept = after.draft(null, draft.id)
  assert.deepEqual([row.pending, row.conflict, kept.pending], [false, true, false])
  assert.equal(kept.conflict.paragraphs[0].text, 'Theirs')
})

test('nothing is sent when this Mac cannot keep the draft first', async t => {
  const f = setup(t), host = f.host()
  fs.writeFileSync(join(f.hostDir, 'page-drafts-v1'), '')
  assert.deepEqual(await host.save(null, write('Plan', 'One')), { state: 'unkept' })
  f.revoked = true
  assert.deepEqual(await host.save(null, write('Plan', 'One')), { state: 'unkept' })
  assert.deepEqual(f.saves(), [])
})

test('a damaged draft is counted, kept, and hides no other', async t => {
  const f = setup(t), host = f.host()
  host.keep(null, write('Good', 'x'))
  const bad = join(f.hostDir, 'page-drafts-v1', randomUUID() + '.json')
  fs.writeFileSync(bad, '{"ship":"other"}', { mode: 0o600 })
  const list = await host.list()
  assert.deepEqual([list.drafts.length, list.unreadable], [1, 1])
  assert(fs.existsSync(bad))
})

test('Search reads each Page at its listed revision, once, and says which it could not', async t => {
  const f = setup(t), host = f.host()
  const a = f.engine.write('A', 'alpha'), b = f.engine.write('B', 'beta')
  f.engine.edit(a, 'A', 'alpha two')
  f.engine.unreadable.add(b)
  const search = searching(host), found = await search()
  assert.equal(found.unread, 1)
  assert.deepEqual(found.rows.map(p => [p.title, p.seq, p.lines]), [['A', 2, ['alpha two']]])
  f.engine.unreadable.clear()
  f.engine.calls.length = 0
  assert.equal((await search()).rows.length, 2)
  assert.deepEqual(f.engine.calls.filter(c => c[0] === 'read'), [['read', b, 1]])
  f.engine.old = true
  const old = await search()
  assert.deepEqual([old.state, old.rows], ['unsupported', []])
  f.engine.old = false
  f.engine.calls.length = 0
  f.engine.edit(b, 'B', 'beta two')
  assert.deepEqual((await search()).rows.map(p => p.lines[0]).sort(), ['alpha two', 'beta two'])
  assert.deepEqual(f.engine.calls.filter(c => c[0] === 'read'), [['read', b, 2]], 'only the Page that changed')
})

test('a long title is cut between whole characters, so the other version can be saved', async t => {
  const family = '👨‍👩‍👧‍👦', accented = 'e\u0301'
  for (const [title, start] of [['x'.repeat(256), 'x'.repeat(240)], [family.repeat(36), family.repeat(34)],
    [accented.repeat(128), accented.repeat(120)], ['x'.repeat(240), 'x'.repeat(240)], ['Plan', 'Plan']]) {
    const f = setup(t), host = f.host()
    const { version } = await host.save(null, write(title, 'One'))
    f.engine.edit(version.page, title, 'Theirs')
    assert.equal((await host.save(null, from(version, 'Mine'))).state, 'conflict')
    const [{ id }] = (await host.list()).drafts
    await host.useSaved(null, host.draft(null, id).draft)
    const [kept] = (await host.list()).drafts
    assert.equal(kept.title, start + ' (other version)')
    assert.ok([...kept.title].length <= 256)
    assert.equal((await host.save(null, host.draft(null, kept.id).draft)).state, 'saved')
  }
})

test('a start clears only what its own interrupted writes left', async t => {
  const f = setup(t), draft = write('Good', 'x')
  f.host().keep(null, draft)
  const dir = join(f.hostDir, 'page-drafts-v1'), left = `${draft.id}.json.${randomUUID()}.tmp`
  const others = [`${randomUUID()}.json`, 'notes.tmp', `${draft.id}.json.tmp`, `other.json.${randomUUID()}.tmp`, `${left}.old`]
  for (const name of [left, ...others]) fs.writeFileSync(join(dir, name), 'half a dra', { mode: 0o600 })
  const folder = `${draft.id}.json.${randomUUID()}.tmp`
  fs.mkdirSync(join(dir, folder))
  const host = f.host()
  assert.deepEqual((await host.list()).drafts.map(d => d.title), ['Good'])
  assert.deepEqual(f.files().sort(), [`${draft.id}.json`, folder, ...others].sort())
  // Only at the start: later a name like this may be a write under way.
  fs.writeFileSync(join(dir, left), 'half a dra', { mode: 0o600 })
  await host.list()
  assert.ok(f.files().includes(left))
})

const TIDES = { kind: 'voyage', id: 'tides' }, HARBOR = { kind: 'mission', id: 'harbor' }
const arranges = f => f.engine.calls.filter(c => c[0] === 'arrange')

test('a Page is moved, archived and brought back, each from the number it was listed with', async t => {
  const f = setup(t, pagesEngine('demo', 2, true)), host = f.host(), page = f.engine.write('Plan', 'x')
  const row = async () => (await host.list()).pages[0]
  assert.deepEqual([(await host.list()).places, (await row()).place, (await row()).number, (await row()).archived], [true, { kind: 'ship' }, 0, false])
  assert.equal((await host.arrange(null, page, 0, { kind: 'move', place: TIDES })).state, 'arranged')
  const put = await host.arrange(null, page, 1, { kind: 'archive' })
  assert.deepEqual([put.arrangement.place, put.arrangement.archived], [TIDES, true])
  assert.deepEqual([(await row()).place, (await row()).number, (await row()).archived], [TIDES, 2, true])
  assert.deepEqual([(await row()).arranged.by, (await row()).arranged.only], ['person:owner', undefined])
  assert.equal((await host.arrange(null, page, 2, { kind: 'unarchive' })).arrangement.archived, false)
  // From a number that has passed, nothing changes and the answer says what holds.
  const late = await host.arrange(null, page, 1, { kind: 'move', place: HARBOR })
  assert.deepEqual([late.state, late.arrangement.place, late.arrangement.number], ['conflict', TIDES, 3])
})

test('a lost answer to a move is asked for once more under its key, and moves once', async t => {
  const f = setup(t, pagesEngine('demo', 2, true)), page = f.engine.write('Plan', 'x')
  f.engine.lose = 'reply'
  assert.equal((await f.host().arrange(null, page, 0, { kind: 'move', place: TIDES })).state, 'arranged')
  const [first, second, ...more] = arranges(f)
  assert.deepEqual([first, more, f.engine.where(page).number], [second, [], 1])
  f.engine.native.arrangePage = async () => ({ state: 'unknown' })
  assert.equal((await f.host().arrange(null, page, 1, { kind: 'archive' })).state, 'unknown')
})

test('a view names a place by its kind and slug, and nothing else reaches the Engine', async t => {
  const f = setup(t, pagesEngine('demo', 2, true)), host = f.host(), page = f.engine.write('Plan', 'x')
  for (const [at, base, change] of [['../x', 0, { kind: 'archive' }], [page, -1, { kind: 'archive' }], [page, 0.5, { kind: 'archive' }], [page, 0, { kind: 'delete' }], [page, 0, undefined],
    [page, 0, { kind: 'archive', ship: 'other' }], [page, 0, { kind: 'move' }], [page, 0, { kind: 'move', place: { kind: 'ship', id: 'other' } }], [page, 0, { kind: 'move', place: { kind: 'voyage', id: '' } }],
    [page, 0, { kind: 'move', place: { kind: 'page', id: page } }]]) assert.equal((await host.arrange(null, at, base, change)).state, 'refused')
  assert.equal(host.place(null, '../x', TIDES).state, 'failed')
  assert.equal(host.place(null, randomUUID(), { kind: 'voyage' }).state, 'failed')
  f.stopped = true
  assert.equal((await host.arrange(null, page, 0, { kind: 'archive' })).state, 'unavailable')
  assert.deepEqual([arranges(f), f.files()], [[], []])
})

test('a Page begun in a Voyage is saved into it, through a lost answer and a restart', async t => {
  const f = setup(t, pagesEngine('demo', 2, true)), host = f.host(), plan = write('Plan', 'One')
  assert.equal(host.place(null, plan.id, TIDES).state, 'kept')
  assert.equal(host.keep(null, plan).state, 'kept')
  assert.deepEqual((await f.host().list()).drafts.map(d => d.place), [TIDES])
  // The Page is saved, and the Engine goes before it can be moved.
  const { arrangePage } = f.engine.native
  f.engine.native.arrangePage = async () => ({ state: 'unavailable' })
  const { version } = await host.save(null, plan)
  assert.equal(f.engine.where(version.page).number, 0)
  f.engine.native.arrangePage = arrangePage
  const list = await f.host().list()
  assert.deepEqual([list.pages[0].place, list.drafts, f.files()], [TIDES, [], []])
  // Moved on by hand since, it isn't sent back.
  f.engine.move(version.page, { kind: 'move', place: HARBOR })
  assert.deepEqual((await f.host().list()).pages[0].place, HARBOR)
})

test('a discarded Page takes its place with it, and an orphaned place is cleared at a start', async t => {
  const f = setup(t, pagesEngine('demo', 2, true)), host = f.host(), plan = write('Plan', 'One')
  host.place(null, plan.id, TIDES)
  host.keep(null, plan)
  assert.equal(f.files().length, 2)
  await host.discard(null, plan.id)
  assert.deepEqual(f.files(), [])
  host.place(null, randomUUID(), TIDES)
  const next = f.host(), other = write('Other', 'x')
  next.keep(null, other)
  assert.deepEqual(f.files(), [other.id + '.json'])
})

test('an Engine without places lists as before, and moves nothing', async t => {
  const f = setup(t), host = f.host(), page = f.engine.write('Plan', 'x')
  const list = await host.list()
  assert.deepEqual([list.state, 'places' in list, 'place' in list.pages[0]], ['ok', false, false])
  assert.equal((await host.arrange(null, page, 0, { kind: 'archive' })).state, 'unsupported')
  delete f.engine.native.arrangePage
  assert.equal((await host.arrange(null, page, 0, { kind: 'archive' })).state, 'unsupported')
})

test('one window is all the app allows, which Pages drafts rely on', () => {
  const main = fs.readFileSync(join(__dirname, '..', 'main.cjs'), 'utf8')
  assert.ok(main.includes('const windows = codex || work || journey ? 1 : 2\n') && main.includes('if (views.size >= windows '),
    'Two windows on one draft write over each other. Read ONE WINDOW ONLY in pages-main.cjs before you change this.')
})

test('a view names a draft and text, never a Ship, key, operation or path', async t => {
  const f = setup(t), host = f.host(), good = write('<img src=x onerror=alert(1)>', '<script>one</script>')
  for (const bad of [null, [], { ...good, ship: 'other' }, { ...good, key: 'k' }, { ...good, kind: 'share' }, { ...good, id: '../x' },
    { ...good, page: 'pg_1', base: 1 }, { ...good, base: 2 }, { ...good, title: '\ud800' }, { ...good, title: 1n },
    { ...good, parts: [good.parts[0], good.parts[0]] }, { ...good, title: 'x'.repeat(1024 * 1024) }]) {
    assert.equal(host.keep(null, bad).state, 'failed')
    assert.equal((await host.save(null, bad)).state, 'unsent')
  }
  assert.equal(host.draft(null, '../../x').state, 'failed')
  assert.equal((await host.discard(null, '../../x')).state, 'held')
  assert.equal((await host.page(null, '../x')).state, 'unavailable')
  assert.deepEqual([f.files(), f.engine.calls], [[], []])
  // Markup is text all the way through.
  const { version } = await host.save(null, good)
  assert.equal(version.title, good.title)
  assert.equal(version.paragraphs[0].text, '<script>one</script>')
})

test('a draft moves to a newer revision only from the one it stands on', async t => {
  const f = setup(t), host = f.host(), { version } = await host.save(null, write('Plan', 'One', 'Two'))
  const mine = from(version, 'One, mine', 'Two'), on = (base, ...texts) => ({ ...from({ ...version, revision: base }, ...texts), id: mine.id })
  assert.deepEqual(host.keep(null, mine), { state: 'kept' })
  f.engine.mate(version.page, p => ({ paragraphs: [p.paragraphs[0], { ...p.paragraphs[1], text: 'Two, hers' }] }))
  const next = on(2, 'One, mine', 'Two, hers')
  assert.deepEqual(host.keep(null, next), { state: 'stale' }, 'not without saying so')
  for (const wrong of [0, 2, 3, null, '1']) assert.deepEqual(host.keep(null, next, wrong), { state: 'stale' }, String(wrong))
  assert.equal(host.draft(null, mine.id).draft.base, 1)
  assert.deepEqual(host.keep(null, next, 1), { state: 'kept' })
  assert.deepEqual(host.draft(null, mine.id).draft, next)
  assert.deepEqual(host.keep(null, on(3, 'x', 'y'), 1), { state: 'stale' }, 'it stands on 2 now')
  const said = await host.save(null, next)
  assert.equal(said.state, 'saved')
  assert.deepEqual(said.version.paragraphs.map(p => p.text), ['One, mine', 'Two, hers'])
  assert.deepEqual(f.files(), [])
})

test('a save that meets an edit of another block is given both, joined, and no conflict is filed', async t => {
  const f = setup(t), host = f.host(), { version } = await host.save(null, write('Plan', 'One', 'Two')), mine = from(version, 'One, mine', 'Two')
  f.engine.mate(version.page, p => ({ paragraphs: [p.paragraphs[0], { ...p.paragraphs[1], text: 'Two, hers' }] }))
  const said = await host.save(null, mine)
  assert.deepEqual([said.state, said.by, said.from, said.current.revision], ['conflict', 'agent:first-mate@demo', version, 2])
  assert.deepEqual([said.joined.id, said.joined.base, said.joined.parts.map(p => p.text)], [mine.id, 2, ['One, mine', 'Two, hers']])
  assert.deepEqual(host.draft(null, mine.id), { state: 'ok', draft: mine, pending: false, conflict: null, his: true })
  assert.deepEqual(host.keep(null, said.joined, 1), { state: 'kept' })
  assert.equal((await host.save(null, said.joined)).version.revision, 3)
})

test('only his choice settles a conflict over one block', async t => {
  const f = setup(t), host = f.host(), { version } = await host.save(null, write('Plan', 'One', 'Two')), mine = from(version, 'One, mine', 'Two')
  const hers = text => f.engine.mate(version.page, p => ({ paragraphs: [{ ...p.paragraphs[0], text }, p.paragraphs[1]] }))
  hers('One, hers')
  const said = await host.save(null, mine)
  assert.deepEqual([said.state, 'from' in said, 'joined' in said], ['conflict', false, false])
  hers('One, hers again')
  for (const [base, before] of [[2, 1], [3, 1], [3, 2]]) {
    const next = { ...mine, base }
    assert.deepEqual(host.keep(null, next, before), { state: 'stale' })
    assert.equal((await host.save(null, next)).state, 'stale')
  }
  assert.equal((await host.save(null, mine)).state, 'conflict')
  assert.equal(f.saves().length, 2, 'the Engine was not asked again')
  assert.equal(host.draft(null, mine.id).conflict.revision, 2)
  // His press goes over the version he was shown, and a newer one is asked about in its turn, never joined.
  const over = await host.save(null, mine, true)
  assert.deepEqual([over.state, 'joined' in over, host.draft(null, mine.id).conflict.revision], ['conflict', false, 3])
})

// What the window does with the drafts it finds as it opens, by the desktop's word alone.
async function takeUp(host) {
  const { drafts } = await host.list()
  for (const { id, his, conflict } of drafts) if (his && !conflict) {
    let next = host.draft(null, id).draft
    for (let i = 0; next && i < 4; i++) {
      const said = await host.save(null, next)
      if (said.joined) host.keep(null, said.joined, said.from.revision, true)
      const left = host.draft(null, id)
      next = left.state === 'ok' && left.his && !left.conflict ? left.draft : undefined
    }
  }
}

test('a draft is known as his only by the word of the preload, and only as he left it', async t => {
  const f = setup(t), host = f.host(), { version } = await host.save(null, write('Plan', 'One')), mine = from(version, 'Mine')
  const his = async () => [host.draft(null, mine.id).his, (await f.host().list()).drafts[0].his]
  assert.deepEqual(host.keep(null, mine), { state: 'kept' })
  for (const word of [undefined, false, 1, 'true', {}]) { host.keep(null, mine, undefined, word); assert.deepEqual(await his(), [undefined, undefined], String(word)) }
  host.keep(null, mine, undefined, true); assert.deepEqual(await his(), [true, true])
  host.keep(null, mine); assert.deepEqual(await his(), [true, true], 'the same text kept again is still his')
  // Text he left before and has since changed is not his again because a script keeps it once more.
  const cut = { ...mine, parts: [{ ...mine.parts[0], text: 'Min' }] }
  host.keep(null, cut, undefined, true); assert.deepEqual(await his(), [true, true])
  host.keep(null, mine); assert.deepEqual(await his(), [undefined, undefined], 'older words put back')
  host.keep(null, cut); assert.deepEqual(await his(), [undefined, undefined], 'nor by going back and forth')
  // Other words, blocks, title or revision under the same name are not, as when an older build writes them.
  for (const change of [{ title: 'Other' }, { parts: [{ ...mine.parts[0], text: 'Mallory' }] }, { parts: [] }, { parts: [{ ...mine.parts[0], id: null }] }]) {
    host.keep(null, mine, undefined, true); host.keep(null, { ...mine, ...change }); assert.deepEqual(await his(), [undefined, undefined], JSON.stringify(change))
  }
  const file = join(f.hostDir, 'page-drafts-v1', mine.id + '.json'), row = () => JSON.parse(fs.readFileSync(file, 'utf8'))
  host.keep(null, mine, undefined, true)
  assert.deepEqual(Object.keys(row()).sort(), ['at', 'conflict', 'draft', 'pending', 'ship'], 'a build from before permits reads the draft as ever')
  fs.writeFileSync(file, JSON.stringify({ ...row(), draft: { ...mine, title: 'Written by an older build' } })); assert.deepEqual(await his(), [undefined, undefined])
  // Without permits, and with a broken one, a draft opens and waits.
  const permit = join(f.hostDir, 'page-permits-v1', mine.id + '.json')
  for (const body of ['', '{}', '[1]', 'null']) { host.keep(null, mine, undefined, true); fs.writeFileSync(permit, body); assert.deepEqual([host.draft(null, mine.id).state, await his()], ['ok', [undefined, undefined]], body) }
  host.keep(null, mine, undefined, true); fs.unlinkSync(file); await f.host().list(); assert.equal(fs.existsSync(permit), false, 'a permit goes with its draft')
  assert.deepEqual(host.keep(null, mine, undefined, true), { state: 'kept' })
  await host.save(null, mine); assert.deepEqual([f.files(), fs.readdirSync(join(f.hostDir, 'page-permits-v1'))], [[], []])
})

// The app stops for good at every write to this Mac and on either side of every save. After each
// stop it opens again, and what he had kept goes out once, or waits if it is a real conflict.
for (const story of ['new', 'edit', 'joined', 'typed on', 'clash']) test('killed at each step: ' + story, async t => {
  for (let stop = 0, reached = true; reached; stop++) {
    const f = setup(t), first = story === 'new' ? undefined : (await f.host().save(null, write('Plan', 'One', 'Two'))).version
    if (story === 'joined') f.engine.mate(first.page, p => ({ paragraphs: [p.paragraphs[0], { ...p.paragraphs[1], text: 'Two hers' }] }))
    if (story === 'clash') f.engine.mate(first.page, p => ({ paragraphs: [{ ...p.paragraphs[0], text: 'One hers' }, p.paragraphs[1]] }))
    reached = false
    let count = 0
    const step = () => { if (count++ >= stop) { reached = true; throw Error('killed') } }, real = {}, { savePage } = f.engine.native
    for (const name of ['mkdirSync', 'renameSync', 'unlinkSync']) { real[name] = fs[name]; fs[name] = (...args) => { step(); return real[name](...args) } }
    f.engine.native.savePage = async (...args) => { step(); const said = await savePage(...args); step(); return said }
    const host = f.host(), a = first ? from(first, 'One mine', 'Two') : write('Plan', 'One mine', 'Two'), b = { ...a, parts: [{ ...a.parts[0], text: 'One mine too' }, a.parts[1]] }
    const kept = []
    try {
      for (const d of [a, b]) if (host.keep(null, d, undefined, true).state === 'kept') kept.push(d.parts[0].text)
      if (story === 'typed on') f.engine.during = () => { host.keep(null, { ...b, parts: [{ ...b.parts[0], text: 'One mine too, and on' }, b.parts[1]] }, undefined, true) }
      const said = await host.save(null, b)
      if (said.joined && host.keep(null, said.joined, 1, true).state === 'kept') await host.save(null, said.joined)
    } finally { Object.assign(fs, real); f.engine.native.savePage = savePage; f.engine.during = undefined }
    const again = f.host(), before = again.draft(null, a.id), at = story + ' ' + stop
    await takeUp(again); await takeUp(f.host())
    const all = [...f.engine.pages.values()].map(v => v.map(x => x.version.paragraphs.map(p => p.text))), last = all[0]?.at(-1)
    assert.ok(all.length <= 1, at + ': one Page')
    if (story === 'clash') {
      assert.deepEqual(last, ['One hers', 'Two'], at)
      if (kept.length) assert.match(again.draft(null, a.id).draft.parts[0].text, /^One mine/, at)
      continue
    }
    const texts = all.flat().map(x => x.join('|')); assert.equal(new Set(texts).size, texts.length, at + ': nothing twice ' + texts)
    if (before.state === 'ok') assert.equal(before.his, true, at + ': it is known as his')
    assert.equal(again.draft(null, a.id).state, 'gone', at + ': nothing waits for him')
    if (kept.length) assert.match(last[0], /^One mine/, at)
    if (kept.length === 2) assert.match(last[0], /^One mine too/, at)
    if (kept.length && story === 'joined') assert.equal(last[1], 'Two hers', at)
  }
})

test('text that would be too long joined is his to choose about', async t => {
  const f = setup(t), host = f.host(), { version } = await host.save(null, write('Plan', 'One', 'Two')), mine = from(version, 'a'.repeat(40000), 'Two')
  f.engine.mate(version.page, p => ({ paragraphs: [p.paragraphs[0], { ...p.paragraphs[1], text: 'b'.repeat(40000) }] }))
  const said = await host.save(null, mine)
  assert.deepEqual([said.state, 'joined' in said, host.draft(null, mine.id).conflict.revision], ['conflict', false, 2])
})

test('a draft with a save that may have been made is not moved', async t => {
  const f = setup(t), host = f.host(), { version } = await host.save(null, write('Plan', 'One')), mine = from(version, 'Mine')
  f.engine.lose = 'reply'
  assert.equal((await host.save(null, mine)).state, 'unknown')
  assert.deepEqual(host.keep(null, { ...from({ ...version, revision: 2 }, 'Mine'), id: mine.id }, 1), { state: 'stale' })
  assert.equal(host.draft(null, mine.id).pending, true)
})

test('the saved Pages are listed with who saved them, and without drafts', async t => {
  const f = setup(t), host = f.host(), page = f.engine.mateWrites('Hers', 'x')
  host.keep(null, write('Mine', 'y'))
  const said = await host.latest()
  assert.deepEqual([Object.keys(said), said.pages.map(p => [p.page, p.by])], [['state', 'pages'], [[page, 'agent:first-mate@demo']]])
  assert.equal((await host.page(null, page)).by, 'agent:first-mate@demo')
  f.engine.off = true
  assert.deepEqual(await host.latest(), { state: 'unavailable' })
})

test('every Pages request goes through the trusted gate', async () => {
  const main = fs.readFileSync(join(__dirname, '..', 'main.cjs'), 'utf8')
  const gate = main.slice(main.indexOf('  const trusted = (e) =>'), main.indexOf('  const broadcast = '))
  const runtime = fs.readFileSync(join(__dirname, '..', 'crew-runtime.cjs'), 'utf8')
  const wiring = runtime.slice(runtime.indexOf('  if (runtime.pages) {'), runtime.indexOf('  return { ...host, hasStructure'))
  assert(gate && wiring)
  const handlers = new Map(), reached = [], url = 'development://local/index.html'
  const frame = { url }, sender = { mainFrame: frame }
  const names = ['list', 'latest', 'page', 'draft', 'keep', 'discard', 'useSaved', 'save', 'arrange', 'place']
  vm.runInNewContext(gate + wiring, { Error, url, log: { traced: (_, run) => run() }, views: new Set([sender]), ipcMain: { handle: (key, fn) => handlers.set(key, fn) },
    crewHost: { hasPages: true }, followLink: () => reached.push('link'), runtime: { pages: Object.fromEntries(names.map(name => [name, () => reached.push(name)])) } })
  // The ten, and the one that opens a link.
  assert.equal(handlers.size, 11)
  assert(handlers.has('page-link'))
  const stranger = { mainFrame: frame }
  for (const [key, fn] of handlers) {
    assert.match(key, /^(pages-|page-link$)/)
    for (const event of [{ sender: stranger, senderFrame: frame }, { sender, senderFrame: { url } },
      { sender: { ...sender }, senderFrame: frame }]) assert.throws(() => fn(event), /unbound view/)
  }
  frame.url = 'development://local/other.html'
  for (const fn of handlers.values()) assert.throws(() => fn({ sender, senderFrame: frame }), /unbound view/)
  assert.deepEqual(reached, [])
  frame.url = url
  for (const fn of handlers.values()) fn({ sender, senderFrame: frame })
  assert.deepEqual(reached.sort(), [...names, 'link'].sort())
})
