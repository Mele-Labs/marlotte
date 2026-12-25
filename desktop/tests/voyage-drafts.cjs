'use strict'
// node --test desktop/tests/voyage-drafts.cjs. The owner's unsent words on a Voyage, kept on this Mac.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), { join } = require('node:path')
const { open, conversations, pictures } = require('../voyage-drafts.cjs')

const words = { fields: { 'answer-ve_7-text': 'Two', 'answer-ve_8-1': true } }
const place = t => {
  const dir = fs.mkdtempSync(join(os.tmpdir(), 'voyage-drafts-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return { dir, folder: join(dir, 'voyage-drafts-v1'), file: join(dir, 'voyage-drafts-v1/drafts.json') }
}

test('what was kept is there when the app opens again, readable only by its owner', t => {
  const { dir, folder, file } = place(t)
  assert.deepEqual(open(dir).read(), { fields: {} })
  assert.equal(open(dir).keep(words), true)
  assert.deepEqual(open(dir).read(), words)
  assert.equal(fs.statSync(folder).mode & 0o777, 0o700)
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
  assert.deepEqual(fs.readdirSync(folder), ['drafts.json'])
})
test('Discuss notes an earlier build kept beside them stay on this Mac', t => {
  const { dir, folder, file } = place(t), talk = { 'reminders/ve_7/discuss': { text: 'Why?', revision: 'r1', passage: '' } }
  fs.mkdirSync(folder, { mode: 0o700 })
  fs.writeFileSync(file, JSON.stringify({ at: 1, fields: { a: 'One' }, talk }), { mode: 0o600 })
  assert.deepEqual(open(dir).read(), { fields: { a: 'One' } })
  assert.equal(open(dir).keep(words), true)
  assert.deepEqual([open(dir).read(), JSON.parse(fs.readFileSync(file)).talk], [words, talk])
})
test('anything but drafts is refused, and leaves what was kept', t => {
  const { dir } = place(t), d = open(dir)
  d.keep(words)
  for (const bad of [null, [], {}, { ...words, more: 1 }, { ...words, fields: { a: 1 } },
    { ...words, fields: { a: 'x'.repeat(4 * 1024 * 1024) } }]) assert.equal(d.keep(bad), false)
  assert.deepEqual(d.read(), words)
})
test('a file that can\'t be read is an error, never an empty start', t => {
  const { dir, file } = place(t)
  open(dir).keep(words)
  fs.writeFileSync(file, '{"at":1,"fields"')
  assert.throws(() => open(dir).read())
})
test('a file that can\'t be read is never written over', t => {
  const { dir, file } = place(t), drafts = open(dir)
  drafts.keep(words)
  fs.writeFileSync(file, '{"at":1,"fields":{"answer-a-text":"Half a thou')
  assert.equal(drafts.keep(words), false)
  assert.match(fs.readFileSync(file, 'utf8'), /Half a thou$/)
  const kept = drafts.aside()
  assert.match(fs.readFileSync(kept, 'utf8'), /Half a thou$/)
  assert.equal(drafts.keep(words), true)
  assert.match(fs.readFileSync(kept, 'utf8'), /Half a thou$/)
})
test('a folder that can\'t be written says so', t => {
  const { dir, folder } = place(t)
  open(dir).keep(words)
  fs.chmodSync(folder, 0o500)
  try { assert.equal(open(dir).keep({ fields: {} }), false) } finally { fs.chmodSync(folder, 0o700) }
  assert.deepEqual(open(dir).read(), words)
})
test('a conversation’s words are kept apart, for each crew member', t => {
  const { dir } = place(t), mine = open(dir, conversations), said = { 'first-mate': { text: 'Add reminders', about: { kind: 'Page', id: 'pg_1', name: 'Plan' } }, engineer: { text: 'Hello' } }
  assert.deepEqual(mine.read(), {})
  open(dir).keep(words)
  assert.equal(mine.keep(said), true)
  assert.deepEqual([open(dir, conversations).read(), open(dir).read()], [said, words])
  for (const bad of [null, [], { '../x': { text: 'a' } }, { engineer: 'a' }, { engineer: { text: 1 } }, { engineer: { text: 'a', about: { kind: 'Page' } } }]) assert.equal(mine.keep(bad), false)
  assert.deepEqual(mine.read(), said)
})
test('only pictures are kept as pictures, and only while something names them', t => {
  const { dir } = place(t), mine = pictures(dir), src = 'data:image/png;base64,AAAA', file = mine.keep(src)
  assert.equal(mine.read(file), src)
  assert.equal(mine.keep(src), file)
  for (const bad of ['file:///etc/passwd', 'data:text/html;base64,AAAA', undefined]) assert.equal(mine.keep(bad), false)
  const other = mine.keep('data:image/gif;base64,AAAA')
  mine.sweep(new Set([file]))
  assert.deepEqual([mine.read(file), mine.read(other)], [src, undefined])
})
test('scripts/try-marlotte carries them to the next build', t => {
  const { dir } = place(t), host = join(dir, 'fixture.crew-hosts/marlotte')
  fs.mkdirSync(host, { recursive: true, mode: 0o700 })
  open(host).keep(words)
  open(host, conversations).keep({ engineer: { text: 'Hello' } })
  const file = pictures(host).keep('data:image/png;base64,AAAA')
  const found = require('../../scripts/try-marlotte').words(dir)
  assert.deepEqual(Object.keys(found), ['voyage-drafts-v1/drafts', 'own-drafts-v1/drafts', 'own-pictures-v1/' + file].map(x => `fixture.crew-hosts/marlotte/${x}.json`))
})
