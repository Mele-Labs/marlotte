'use strict'
// node --test desktop/tests/result-media.cjs. Made-up files in a disposable folder.
const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const media = require('../result-media.cjs')

const sha = data => createHash('sha256').update(data).digest('hex')
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'result-media-')))
after(() => fs.rmSync(base, { recursive: true, force: true }))
const png = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d', 'hex'), Buffer.from('IHDR'), Buffer.alloc(32, 1)])
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(32, 2)])

let count = 0
function setup() {
  const dir = join(base, 'case' + ++count), repo = join(dir, 'repo')
  fs.mkdirSync(join(repo, 'shots'), { recursive: true })
  const put = (name, bytes = png, under = repo) => {
    fs.writeFileSync(join(under, name), bytes)
    return { kind: 'file', id: join(under, name), sha256: sha(bytes) }
  }
  const files = media.open(repo)
  const list = (...refs) => files.list('v', { entry: 've_1', refs })
  const view = (refs, extra = {}) => ({ state: 'ready', voyage: { slug: 'v' }, steps: [{}, { assignment: { handback: { entry: 've_1', refs } } }], earlier: [], ...extra })
  return { dir, repo, put, files, list, view }
}
const state = rows => rows.map(r => r.state)

test('a picture and a video open as recorded, and the renderer gets no path', () => {
  const s = setup(), refs = [s.put('shots/after.png'), s.put('run.MP4', mp4)]
  const rows = s.list(...refs, { kind: 'commit', id: 'abc' }, { kind: 'file', id: join(s.repo, 'notes.md'), sha256: sha('x') }, refs[0])
  assert.deepEqual(rows.map(({ ticket, ...r }) => r), [
    { name: 'after.png', kind: 'image', state: 'ready' }, { name: 'run.MP4', kind: 'video', state: 'ready' }], 'Each once, and nothing else')
  for (const r of rows) assert.match(r.ticket, /^result-[0-9a-f]{64}$/)
  assert.doesNotMatch(JSON.stringify(rows), new RegExp(s.dir))
  assert.deepEqual(s.files.load(s.view(refs), rows[0].ticket), { state: 'ready', kind: 'image', src: 'data:image/png;base64,' + png.toString('base64') })
  assert.deepEqual(s.files.load(s.view(refs), rows[1].ticket), { state: 'ready', kind: 'video', src: 'data:video/mp4;base64,' + mp4.toString('base64') })
  const earlier = s.view([], { earlier: [{ assignment: { handback: { entry: 've_1', refs } } }] })
  assert.equal(s.files.load(earlier, rows[0].ticket).state, 'ready')
})

test('a ticket opens only what the record shown now offers', () => {
  const s = setup(), refs = [s.put('a.png')], [{ ticket }] = s.list(...refs)
  for (const view of [undefined, { state: 'empty' }, s.view(refs, { lost: 'unreachable' }), s.view(refs, { partial: true }),
    s.view(refs, { voyage: { slug: 'other' } }), s.view([]), s.view([{ ...refs[0], sha256: sha('other') }])])
    assert.equal(s.files.load(view, ticket).state, 'unavailable')
  for (const bad of ['result-' + '0'.repeat(64), refs[0].id, undefined, {}]) assert.equal(s.files.load(s.view(refs), bad).state, 'unavailable')
})

test('a missing or changed file says so, also after it was listed as ready', () => {
  const s = setup(), refs = [s.put('a.png')], [{ ticket }] = s.list(...refs)
  const both = expected => {
    const [{ state, reason }] = s.list(...refs)
    assert.deepEqual({ state, reason }, expected)
    assert.deepEqual(s.files.load(s.view(refs), ticket), expected)
  }
  fs.writeFileSync(refs[0].id, Buffer.concat([png, Buffer.from('more')]))
  both({ state: 'changed', reason: 'The file changed after it was recorded.' })
  // The same size, with its time put back.
  fs.writeFileSync(refs[0].id, png)
  const { atime, mtime } = fs.statSync(refs[0].id)
  assert.deepEqual(state(s.list(...refs)), ['ready'])
  fs.writeFileSync(refs[0].id, Buffer.from(png).fill(9, 40))
  fs.utimesSync(refs[0].id, atime, mtime)
  both({ state: 'changed', reason: 'The file changed after it was recorded.' })
  fs.unlinkSync(refs[0].id)
  both({ state: 'missing', reason: 'The file is no longer there.' })
  assert.deepEqual(state(s.list({ ...refs[0], id: join(s.repo, 'gone', 'a.png') })), ['missing'])
})

test('nothing outside the repository is read, whatever path a record names', () => {
  const s = setup(), sibling = join(s.dir, 'repo-other')
  fs.mkdirSync(sibling)
  const out = s.put('out.png', png, s.dir), near = s.put('near.png', png, sibling)
  const ids = [out.id, near.id, s.repo + '/../out.png', s.repo + '/shots/../../out.png', '~/out.png', '~/../out.png', s.repo + '\0/a.png']
  const relative = ['shots/a.png', '../out.png']
  for (const id of [...ids, ...relative]) {
    const [row] = s.list({ ...out, id })
    assert.deepEqual([row.state, row.reason], ['refused', relative.includes(id) ? 'Its path is relative, so which file it names isn’t known.' : 'It is outside the repository this app reads.'], id)
    assert.equal(s.files.load(s.view([{ ...out, id }]), row.ticket).state, 'refused')
  }
  // Not there either, which isn't said.
  assert.deepEqual(state(s.list({ ...out, id: join(s.dir, 'none.png') })), ['refused'])
  assert.deepEqual(state(media.open(undefined).list('v', { entry: 've_1', refs: [out] })), ['refused'])
})

test('a link is refused as a file, as a folder on the way, and when it replaces a listed file', () => {
  const s = setup(), out = s.put('out.png', png, s.dir), real = s.put('real.png')
  fs.symlinkSync(out.id, join(s.repo, 'link.png'))
  fs.symlinkSync(real.id, join(s.repo, 'within.png'))
  fs.symlinkSync(s.dir, join(s.repo, 'folder'))
  fs.linkSync(out.id, join(s.repo, 'hard.png'))
  const at = name => ({ ...out, id: join(s.repo, name) })
  assert.deepEqual(s.list(at('link.png'), at('within.png'), at('folder/out.png'), at('hard.png')).map(r => [r.state, r.reason]), [
    ['refused', 'It is reached through a link.'], ['refused', 'It is reached through a link.'], ['refused', 'It is reached through a link.'],
    ['refused', 'It isn’t an ordinary file.']])
  const [row] = s.list(real)
  assert.equal(row.state, 'ready')
  fs.unlinkSync(real.id)
  fs.symlinkSync(out.id, real.id)
  assert.deepEqual(s.files.load(s.view([real]), row.ticket), { state: 'refused', reason: 'It is reached through a link.' })
})

test('a repository configured through a link is read by either of its names', () => {
  const s = setup(), file = s.put('a.png'), link = join(s.dir, 'link')
  fs.symlinkSync(s.repo, link)
  const rows = media.open(link).list('v', { entry: 've_1', refs: [file, { ...file, id: join(link, 'a.png') }] })
  assert.deepEqual(state(rows), ['ready', 'ready'])
})

test('a file that isn’t what its name says, too large, special or without a hash is refused', () => {
  const s = setup()
  const wrong = [s.put('text.png', Buffer.from('<svg onload="x">'.repeat(4))), s.put('film.png', mp4), s.put('still.mp4', png),
    s.put('movie.mp4', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypqt  '), Buffer.alloc(32)])), s.put('empty.png', Buffer.alloc(0))]
  assert.deepEqual(s.list(...wrong).map(r => [r.state, r.reason]), [
    ['refused', 'It isn’t a PNG image.'], ['refused', 'It isn’t a PNG image.'], ['refused', 'It isn’t an MP4 video.'],
    ['refused', 'It isn’t an MP4 video.'], ['refused', 'It isn’t a PNG image.']])
  const large = s.put('large.png')
  fs.truncateSync(large.id, media.SIZE + 1)
  fs.mkdirSync(join(s.repo, 'dir.png'))
  execFileSync('mkfifo', [join(s.repo, 'pipe.png')])
  assert.deepEqual(s.list(large, { ...large, id: join(s.repo, 'dir.png') }, { ...large, id: join(s.repo, 'pipe.png') },
    { kind: 'file', id: s.put('bare.png').id }).map(r => [r.state, r.reason]), [
    ['refused', 'It is larger than 16 MB.'], ['refused', 'It isn’t an ordinary file.'], ['refused', 'It isn’t an ordinary file.'],
    ['refused', 'It was recorded without a SHA-256, so it can’t be checked.']])
})

test('a result shows a limited number of files, and says so for the rest', () => {
  const s = setup(), refs = Array.from({ length: media.COUNT + 1 }, (_, i) => s.put(`n${i}.png`))
  const rows = s.list(...refs)
  assert.deepEqual(state(rows), [...Array(media.COUNT).fill('ready'), 'refused'])
  assert.equal(rows.at(-1).reason, 'Only the first 12 files of a result are shown.')
  assert.equal(s.files.load(s.view(refs), rows.at(-1).ticket).state, 'refused')
})
