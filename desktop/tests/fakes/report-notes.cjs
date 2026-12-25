'use strict'
// A note the owner left, with its picture and logs in the Engine's folder as crates/marlotte-engine/src/reports.rs lays
// them down, and a stand-in for the Engine's command that shows it.
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), { randomBytes } = require('node:crypto')

// A picture of nothing but noise, which no format makes small.
function png(width, height) {
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(zlib.crc32(body), body.length + 4); return out }
  const head = Buffer.alloc(13); head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 2, 0, 0, 0], 8)
  const rows = randomBytes((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) rows[y * (width * 3 + 1)] = 0
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))])
}

// `home` is the Engine's. Each file is [kind, media type, name, what is in it]. Returns the command.
function note(home, number, files) {
  const dir = path.join(home, 'reports', String(number)), cli = path.join(home, 'show-note')
  fs.mkdirSync(dir, { recursive: true })
  const attachments = files.map(([kind, media_type, name, data]) => {
    if (data !== undefined) fs.writeFileSync(path.join(dir, name), data)
    return { kind, media_type, bytes: Buffer.byteLength(data ?? ''), path: path.join(dir, name) }
  })
  const results = { 'catalogue.list': { operations: [] }, 'reports.show': { report: number, note: 'The rail is too wide.', sent_by: { kind: 'person', id: 'owner' }, attachments }, 'threads.list': { threads: [] } }
  fs.writeFileSync(cli, `#!${process.execPath}
const op = process.argv[process.argv.indexOf('call') + 1], result = ${JSON.stringify(results)}[op]
console.log(JSON.stringify({ ok: true, receipt: { op, caller: { kind: 'agent', id: 'first-mate@demo', binding: 'cb_1' } }, result }))
`, { mode: 0o700 })
  return cli
}
module.exports = { png, note }
