'use strict'
// node --test desktop/tests/archive-check.cjs. That a packaged archive which lost bytes is told from a whole one.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), { join, dirname } = require('node:path')
const { createHash } = require('node:crypto')
const { wrong } = require('../archive-check.cjs')

const files = { 'package.json': '{}', 'sub/a.cjs': 'exports.a = 1\n', 'z.cjs': 'exports.z = 1\n', 'empty': '' }
// An archive as @electron/asar lays it out: a list of files, then their bytes.
function made(t) {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'archive-check-')), source = join(root, 'src'), archive = join(root, 'app.asar')
  t.after(() => fs.rmSync(root, { recursive: true }))
  const list = { files: {} }; let offset = 0
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(dirname(join(source, file)), { recursive: true }); fs.writeFileSync(join(source, file), text)
    const parts = file.split('/'), last = parts.pop(); let at = list
    for (const part of parts) at = at.files[part] ??= { files: {} }
    at.files[last] = { size: text.length, offset: String(offset), integrity: { algorithm: 'SHA256', hash: createHash('sha256').update(text).digest('hex') } }
    offset += text.length
  }
  const json = Buffer.from(JSON.stringify(list)), head = Buffer.alloc(16), pad = Buffer.alloc((4 - json.length % 4) % 4), size = json.length + pad.length
  head.writeUInt32LE(4, 0); head.writeUInt32LE(size + 8, 4); head.writeUInt32LE(size + 4, 8); head.writeUInt32LE(json.length, 12)
  fs.writeFileSync(archive, Buffer.concat([head, json, pad, Buffer.from(Object.values(files).join(''))]))
  return { archive, source }
}

test('a whole archive passes, alone and against its source', t => {
  const { archive, source } = made(t)
  assert.equal(wrong(archive), null); assert.equal(wrong(archive, source), null)
})
test('an archive cut short, or with a file of zeros, is damaged', t => {
  const { archive } = made(t), whole = fs.readFileSync(archive)
  fs.writeFileSync(archive, whole.subarray(0, -1)); assert.equal(wrong(archive), 'z.cjs is cut short')
  fs.writeFileSync(archive, Buffer.from(whole).fill(0, whole.length - files['z.cjs'].length)); assert.equal(wrong(archive), 'z.cjs is not what was packed')
  fs.writeFileSync(archive, whole.subarray(0, 10)); assert.equal(wrong(archive), 'its archive has no whole list of its files')
})
test('an archive whose list is not one of files is damaged', t => {
  const { archive } = made(t)
  for (const list of ['{}', 'null', '{"files":{"a":null}}']) {
    const head = Buffer.alloc(16); head.writeUInt32LE(8 + list.length, 4); head.writeUInt32LE(list.length, 12)
    fs.writeFileSync(archive, Buffer.concat([head, Buffer.from(list)])); assert.equal(wrong(archive), 'its archive has no whole list of its files', list)
  }
})
test('an archive that is not there, or can’t be read, is not called damaged: it throws why', t => {
  const { archive } = made(t)
  fs.chmodSync(archive, 0); assert.throws(() => wrong(archive), { code: 'EACCES' })
  fs.rmSync(archive); assert.throws(() => wrong(archive), { code: 'ENOENT' })
})
test('an archive that differs from its source is damaged', t => {
  const { archive, source } = made(t)
  fs.writeFileSync(join(source, 'extra'), 'x'); assert.equal(wrong(archive, source), 'extra is missing')
  fs.rmSync(join(source, 'extra')); fs.writeFileSync(join(source, 'sub/a.cjs'), 'x'); assert.equal(wrong(archive, source), 'sub/a.cjs differs from its source')
  fs.rmSync(join(source, 'sub/a.cjs')); assert.equal(wrong(archive, source), 'sub/a.cjs differs from its source')
})
