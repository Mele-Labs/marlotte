'use strict'
// A file in the app's folder that desktop/keeper.cjs doesn't list may be the owner's: each copy has it, or says why not.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs'), path = require('node:path'), { DatabaseSync } = require('node:sqlite')
const { keeper } = require('../keeper.cjs'), { putBack } = require('../keeper-others.cjs')
const HOSTS = 'fixture.crew-hosts/marlotte', KEY = 'stand-in-for-the-owners-key-0123'

function place(t, more) {
  const top = fs.realpathSync(fs.mkdtempSync('/private/tmp/d21-others-')), base = path.join(top, 'base')
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(base, file)), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(base, file), text) }
  put('fixture/private/owner.token', KEY + '\n')
  new DatabaseSync(path.join(base, 'fixture/fleet.sqlite')).close()
  const keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(top, 'Copies'), ...more })
  return { top, base, put, keep, has: copy => Object.keys(keep.listed(copy)).map(file => path.relative(HOSTS, file)).sort() }
}

test('a file that nothing here knows is in the copy as it is, and named in its record', t => {
  const { put, keep, has } = place(t), odd = Buffer.from([0, 255, 10, 13])
  put(HOSTS + '/presses-v1.jsonl', '["told"]\n'); put(HOSTS + '/new-v1/deep/one.bin', odd); put('test/records/what', 'mine')
  const copy = keep.copyNow([])
  assert.deepEqual(has(copy), ['../../test/records/what', 'new-v1/deep/one.bin', 'presses-v1.jsonl'])
  assert.deepEqual(keep.manifest(copy).others, [HOSTS + '/new-v1/deep/one.bin', 'test/records/what'])
  assert.deepEqual(keep.manifest(copy).left, {})
  assert.ok(keep.listed(copy)[HOSTS + '/new-v1/deep/one.bin'].equals(odd))
  assert.ok(keep.good(copy))
  assert.equal(keep.copyNow([]), copy, 'nothing changed, so no other copy')
  put(HOSTS + '/new-v1/deep/one.bin', 'newer')
  assert.notEqual(keep.copyNow([]), copy)
})

test('no link is followed, nothing outside is read, no key is copied, and each is named with why', t => {
  const { top, base, put, keep, has } = place(t), at = file => path.join(base, HOSTS, file)
  put(HOSTS + '/fine.txt', 'fine'); put(HOSTS + '/crew.token', 'x'); put(HOSTS + '/notes.txt', `it is ${KEY}, in the middle`); put(HOSTS + '/shut.txt', 'shut')
  fs.mkdirSync(path.join(top, 'outside')); fs.writeFileSync(path.join(top, 'outside/his.txt'), 'elsewhere')
  fs.symlinkSync(path.join(top, 'outside'), at('folder')); fs.symlinkSync(path.join(top, 'outside/his.txt'), at('file')); fs.symlinkSync('nowhere', at('gone'))
  fs.chmodSync(at('shut.txt'), 0)
  const copy = keep.copyNow([]), { left } = keep.manifest(copy), why = name => left[path.join(HOSTS, name)]
  assert.deepEqual(has(copy), ['fine.txt'])
  for (const name of ['folder', 'file', 'gone']) assert.match(why(name), /link/, name)
  for (const name of ['crew.token', 'notes.txt']) assert.match(why(name), /holds a key/, name)
  assert.match(why('shut.txt'), /can’t be read: EACCES/)
  for (const file of fs.readdirSync(path.join(top, 'Copies'), { recursive: true, withFileTypes: true })) if (file.isFile()) assert.ok(!/elsewhere|stand-in-for/.test(fs.readFileSync(path.join(file.parentPath, file.name), 'latin1')), file.name)
})

test('the crew’s folder being a link itself, nothing in it is read', t => {
  const { top, base, keep, has } = place(t)
  fs.mkdirSync(path.join(top, 'outside')); fs.writeFileSync(path.join(top, 'outside/his.txt'), 'elsewhere')
  fs.mkdirSync(path.join(base, 'fixture.crew-hosts')); fs.symlinkSync(path.join(top, 'outside'), path.join(base, HOSTS))
  assert.deepEqual(has(keep.copyNow([])), [])
})

test('the owner is told of one that can’t be copied, once, and the rest is copied', async t => {
  const { base, put, keep, has } = place(t), told = [], said = []
  const engine = path.join(base, '../engine')
  fs.writeFileSync(engine, `#!${process.execPath}\nprocess.on('SIGTERM', () => process.exit(0)); require('node:http').createServer((q, s) => s.end('{}')).listen(${JSON.stringify(path.join(base, 'fixture/fleet.sock'))})\n`, { mode: 0o700 })
  put(HOSTS + '/fine.txt', 'fine'); put(HOSTS + '/shut.txt', 'shut'); fs.chmodSync(path.join(base, HOSTS, 'shut.txt'), 0)
  const up = await keep.supervise({ engine, env: {}, every: 50, say: line => said.push(line), tell: (...a) => told.push(a), gone() {}, by: 'this' })
  up.start()
  await new Promise(go => setTimeout(go, 300))
  assert.equal(await up.stop(), true)
  assert.equal(told.length, 1)
  assert.match(told[0].join(' '), /couldn’t back up a file .*Everything else is backed up.*shut\.txt/s)
  assert.equal(said.filter(line => /In this copy as they are.*fine\.txt/s.test(line)).length, 1)
  assert.deepEqual(has(keep.newest()), ['fine.txt'])
})

test('a trial’s copies go on without them', t => {
  const { put, keep, has } = place(t, { all: false })
  put(HOSTS + '/new.txt', 'new')
  assert.deepEqual(has(keep.copyNow([])), [])
})

test('put back, one goes to its place, and beside a newer one both stay', t => {
  const { top, base, put, keep } = place(t), name = file => path.join(HOSTS, file), read = file => fs.readFileSync(file, 'utf8')
  for (const file of ['lost.txt', 'same.txt', 'newer.txt', 'presses-v1.jsonl']) put(name(file), 'old')
  const copy = keep.copyNow([]), aside = path.join(top, 'aside')
  fs.rmSync(path.join(base, name('lost.txt'))); put(name('newer.txt'), 'newer'); put(name('presses-v1.jsonl'), 'newer')
  const { wanted, both } = putBack({ base, files: keep.listed(copy), aside, strange: keep.strange, write: keep.write })
  keep.fill(base, wanted)
  assert.deepEqual(both, [name('newer.txt')])
  assert.deepEqual(['lost.txt', 'same.txt', 'newer.txt', 'presses-v1.jsonl'].map(file => read(path.join(base, name(file)))), ['old', 'old', 'newer', 'newer'])
  assert.equal(read(path.join(aside, name('newer.txt'))), 'old')
})
