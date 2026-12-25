'use strict'
// node --test desktop/tests/private-files.cjs
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const { writer, saveJson, readJson } = require('../private-files.cjs')
const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'private-files-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))

// A writer whose writes finish when they are let.
function held() {
  const writes = []
  return { writes, disk: writer({ n: 0 }, value => new Promise((go, no) => writes.push({ value, go, no }))) }
}
const tick = () => new Promise(setImmediate)
const add = k => all => ({ ...all, [k]: true })

test('changes that come together are one write, and one that comes during a write waits for its own', async () => {
  const { writes, disk } = held(), done = []
  for (const k of ['a', 'b']) void disk.change(add(k)).then(ok => done.push([k, ok]))
  await tick()
  assert.deepEqual([writes.map(w => w.value), disk.get()], [[{ n: 0, a: true, b: true }], { n: 0, a: true, b: true }])
  void disk.change(add('c')).then(ok => done.push(['c', ok]))
  await tick()
  assert.equal(writes.length, 1, 'never two at once')
  writes[0].go(); await tick()
  assert.deepEqual([done, writes[1].value], [[['a', true], ['b', true]], { n: 0, a: true, b: true, c: true }])
  writes[1].go(); await tick()
  assert.deepEqual(done.at(-1), ['c', true])
})

test('what is asked isn’t so until it is on disk, and never is when it can’t be written', async () => {
  const { writes, disk } = held(), done = []
  void disk.ask(add('asked')).then(ok => done.push(ok))
  await tick()
  assert.deepEqual([writes[0].value.asked, disk.get().asked, disk.coming().asked], [true, undefined, true])
  // What happened meanwhile stands, whatever becomes of that, and the next write has nothing of one that failed.
  void disk.change(add('happened'))
  writes[0].no(Error('Full')); await tick()
  assert.deepEqual([done, disk.get(), writes[1].value], [[false], { n: 0, happened: true }, { n: 0, happened: true }])
  void disk.ask(add('again')).then(ok => done.push(ok))
  writes[1].go(); await tick(); writes[2].go(); await tick()
  assert.deepEqual([done, disk.get()], [[false, true], { n: 0, happened: true, again: true }])
})

test('a write is private, leaves nothing beside it, and one that fails leaves the old file whole', async () => {
  const file = path.join(base, 'a.json')
  await saveJson(file, { was: 1 })
  assert.deepEqual([readJson(file), fs.statSync(file).mode & 0o777, fs.readdirSync(base)], [{ was: 1 }, 0o600, ['a.json']])
  await assert.rejects(saveJson(file, { get broken() { throw Error('No') } }))
  assert.deepEqual([readJson(file), fs.readdirSync(base)], [{ was: 1 }, ['a.json']])
})
