'use strict'
// What `report_read` hands over of a note's picture and logs, and that it always says when it isn't all of it.
const { test } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { png, note } = require('./fakes/report-notes.cjs')

async function read(t, ...files) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'report-files-')), cli = note(home, 1, files)
  const tools = require('../tools-main.cjs').session({ cli, home }, path.join(home, 'binding'))
  t.after(async () => { await tools.close(); fs.rmSync(home, { recursive: true, force: true }) })
  const { result } = await tools.answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'report_read', arguments: { report: 1 } } })
  assert.ok(!result.isError, result.content[0].text)
  assert.ok(!JSON.stringify(result).includes(home), 'it names no place in the Engine’s folder')
  return { files: JSON.parse(result.content[0].text).files, rest: result.content.slice(1), chars: result.content[0].text.length }
}

test('a picture and logs that fit are given as they are', async t => {
  const picture = png(40, 30)
  const { files, rest } = await read(t, ['screenshot', 'image/png', 'screenshot.png', picture], ['fleet_log', 'text/plain', 'fleet-log.txt', 'one\ntwo'])
  assert.deepEqual(files, [{ kind: 'screenshot', shown: 'It comes after this.' }, { kind: 'fleet_log', text: 'one\ntwo' }])
  assert.deepEqual(rest, [{ type: 'image', data: picture.toString('base64'), mimeType: 'image/png' }])
})
test('one that is too wide or too heavy is made smaller, and says so', async t => {
  for (const [width, height] of [[2600, 1500], [1500, 1400]]) {
    const { files, rest: [image] } = await read(t, ['screenshot', 'image/png', 'screenshot.png', png(width, height)])
    assert.equal(files[0].shown, `It comes after this. It was ${width} by ${height} and is made smaller here, so fine detail may be lost.`)
    const data = Buffer.from(image.data, 'base64')
    assert.deepEqual([image.mimeType, data.subarray(0, 3).toString('hex')], ['image/jpeg', 'ffd8ff'])
    assert.ok(data.length <= 3_700_000, String(data.length))
    // Its height and width, from the frame's header.
    const at = data.findIndex((b, i) => b === 0xff && [0xc0, 0xc2].includes(data[i + 1]) && data.readUInt16BE(i + 2) === 17)
    assert.ok(Math.max(data.readUInt16BE(at + 5), data.readUInt16BE(at + 7)) <= 2000)
  }
})
test('a long log keeps its end from the start of a line, and says how much is left out', async t => {
  const log = Array.from({ length: 5000 }, (_, n) => `{"n":${n},"said":"höher"}`).join('\n')
  const { files, chars } = await read(t, ['wire_events', 'application/x-ndjson', 'wire-events.jsonl', log], ['fleet_log', 'text/plain', 'fleet-log.txt', log])
  for (const f of files) {
    const bytes = Buffer.byteLength(f.text)
    assert.ok(bytes <= 10_000 && bytes > 9900 && log.endsWith('\n' + f.text))
    assert.equal(f.cut, `Only the last ${bytes} of its ${Buffer.byteLength(log)} bytes are here.`)
  }
  assert.ok(chars < 40_000)
  // The end of one endless line is still given.
  const one = await read(t, ['fleet_log', 'text/plain', 'fleet-log.txt', 'x'.repeat(20_000) + '\n'])
  assert.deepEqual(one.files, [{ kind: 'fleet_log', cut: 'Only the last 10000 of its 20001 bytes are here.', text: 'x'.repeat(9999) + '\n' }])
})
test('one that can’t be read is said to be missing, and the rest is given', async t => {
  const { files, rest } = await read(t, ['screenshot', 'image/png', 'screenshot.png', 'no picture'], ['fleet_log', 'text/plain', 'gone.txt', undefined], ['wire_events', 'application/x-ndjson', 'wire-events.jsonl', 'here'])
  assert.deepEqual(files, [{ kind: 'screenshot', missing: 'Marlotte couldn’t show this picture. Tell the owner if you need it.' }, { kind: 'fleet_log', missing: 'Marlotte couldn’t show this log. Tell the owner if you need it.' }, { kind: 'wire_events', text: 'here' }])
  assert.deepEqual(rest, [])
})
