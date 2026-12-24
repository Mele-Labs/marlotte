'use strict'
// The picture and logs of a note the owner left, as `report_read` hands them over (tools-server.cjs). They lie in the
// Engine's folder, which is shut to every session, so what is in them is given and never where they are.
//
// They have to fit what every agent takes from one tool. Where each limit was read is in docs/design/any-agent/README.md
// ("What a tool may hand over"). At most 2,000 pixels a side, 3.7 MB, and 10,000 bytes of each log.
const { execFile } = require('node:child_process')
const fs = require('node:fs/promises'), { tmpdir } = require('node:os'), { join } = require('node:path')
const SIDE = 2000, BYTES = 3_700_000, LOG = 10_000

const sips = (...args) => new Promise((resolve, reject) => execFile('/usr/bin/sips', args, { env: { PATH: '/usr/bin:/bin' }, timeout: 20_000 }, (error, stdout) => error ? reject(error) : resolve(stdout)))

async function picture({ path, media_type }) {
  const [, width, height] = (/pixelWidth: (\d+)\s+pixelHeight: (\d+)/.exec(await sips('-g', 'pixelWidth', '-g', 'pixelHeight', path)) ?? []).map(Number)
  const shown = (data, mimeType, words) => ({ says: { shown: 'It comes after this.' + words }, image: { type: 'image', data: data.toString('base64'), mimeType } })
  if (Math.max(width, height) <= SIDE && (await fs.stat(path)).size <= BYTES) return shown(await fs.readFile(path), media_type, '')
  const dir = await fs.mkdtemp(join(tmpdir(), 'marlotte-note-'))
  try {
    const small = join(dir, 'small.jpg')
    await sips('-Z', String(Math.min(SIDE, Math.max(width, height))), '-s', 'format', 'jpeg', '-s', 'formatOptions', '80', path, '--out', small)
    const data = await fs.readFile(small)
    if (data.length > BYTES) throw Error('Still too large')
    return shown(data, 'image/jpeg', ` It was ${width} by ${height} and is made smaller here, so fine detail may be lost.`)
  } finally { await fs.rm(dir, { recursive: true, force: true }) }
}

// The end of a log, from the start of a line: what happened last is what the note is about.
async function log({ path }) {
  const file = await fs.open(path)
  try {
    const { size } = await file.stat(), data = Buffer.alloc(Math.min(size, LOG))
    await file.read(data, 0, data.length, size - data.length)
    if (size <= LOG) return { says: { text: data.toString('utf8') } }
    // One line longer than all this is given from inside it.
    const line = data.indexOf(10) + 1, end = line < data.length ? data.subarray(line) : data
    return { says: { cut: `Only the last ${end.length} of its ${size} bytes are here.`, text: end.toString('utf8') } }
  } finally { await file.close() }
}

// What to say of each, and the pictures that go after it.
async function files(attachments) {
  const all = await Promise.all(attachments.filter(a => !a.pruned).map(async a => {
    try { const { says, image } = await (a.kind === 'screenshot' ? picture : log)(a); return { says: { kind: a.kind, ...says }, image } }
    catch { return { says: { kind: a.kind, missing: `Marlotte couldn’t show this ${a.kind === 'screenshot' ? 'picture' : 'log'}. Tell the owner if you need it.` } } }
  }))
  return { files: all.map(x => x.says), images: all.flatMap(x => x.image ?? []) }
}
module.exports = { files }
