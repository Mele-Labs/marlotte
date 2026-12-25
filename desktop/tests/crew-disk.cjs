'use strict'
// node --test desktop/tests/crew-disk.cjs. The crew's folders are the same ones when their disk has another number, as after a
// restart of the Mac (crew-state.cjs).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), { join } = require('node:path')
const { enroll } = require('./fixture-enroll.cjs'), { stage } = require('../crew-state.cjs'), { fixture } = require('./fixtures/crew-roots.cjs')

test('a record from before the Mac was started again still opens, and is left as it was', t => {
  const { options, hostDir } = fixture(t), marker = join(hostDir, 'desktop-roots-v2')
  const record = JSON.parse(fs.readFileSync(marker, 'utf8'))
  const opens = change => {
    const other = structuredClone(record)
    change(other)
    const text = JSON.stringify(other)
    fs.writeFileSync(marker, text)
    try { stage(options) } catch { return false }
    assert.equal(fs.readFileSync(marker, 'utf8'), text)
    return true
  }
  for (let n = 0; n < 8; n++) {
    assert.ok(opens(r => { r[n][0] = '7' }))
    for (const change of [r => { r[n][1] = '7' }, r => { r[n][0] = '7 ' }, r => { r[n][0] = 7 }, r => { r[n] = r[n][1] }, r => { r[n].push('7') }]) assert.ok(!opens(change), n + ' ' + change)
  }
  assert.ok(opens(r => { for (let n = 0; n < 8; n++) r[n][0] = '7' }))
  for (const change of [r => { r[8] = 'other' }, r => { r.push('more') }]) assert.ok(!opens(change))
  fs.writeFileSync(marker, ' '.repeat(16385))
  assert.throws(() => stage(options))
})

// macOS numbers a disk as it is attached, so another one attached first is what a restart does to it.
test('the same disk attached again under another number still opens', { skip: process.platform !== 'darwin' }, t => {
  const { execFileSync } = require('node:child_process')
  const root = fs.realpathSync(fs.mkdtempSync(join(require('node:os').tmpdir(), 'crew-disk-')))
  const at = join(root, 'at'), beside = join(root, 'beside')
  const disk = (...args) => execFileSync('/usr/bin/hdiutil', [...args, '-quiet'], { stdio: 'ignore' })
  const attach = (image, on) => { fs.mkdirSync(on, { recursive: true }); disk('attach', join(root, image), '-nobrowse', '-mountpoint', on) }
  t.after(() => {
    for (const on of [at, beside]) try { disk('detach', on, '-force') } catch { /* it wasn't attached */ }
    fs.rmSync(root, { recursive: true, force: true })
  })
  for (const image of ['one.dmg', 'two.dmg']) disk('create', join(root, image), '-size', '20m', '-fs', 'APFS', '-volname', 'crew')
  attach('one.dmg', at)
  const options = { home: join(at, 'Fleet'), repo: join(at, 'repo'), ship: 'demo' }
  for (const name of ['Fleet', 'repo', 'Fleet.crew-hosts/demo', 'Fleet.crew-worktrees/demo']) fs.mkdirSync(join(at, name), { recursive: true, mode: 0o700 })
  enroll(options)
  const { state } = stage(options), was = fs.statSync(options.home).dev
  disk('detach', at)
  attach('two.dmg', beside)
  attach('one.dmg', at)
  assert.notEqual(fs.statSync(options.home).dev, was)
  assert.equal(require('../crew-state.cjs').pin({ ...options, state }).state, state)
})

test('a folder with an old date is the same folder, and a copy in its place is not', t => {
  const { options, hostDir } = fixture(t)
  const run = (...args) => require('node:child_process').execFileSync(...args)
  for (const dir of [options.home, hostDir, options.repo]) run('/usr/bin/touch', ['-t', '200101010000', dir])
  stage(options)
  fs.renameSync(options.home, options.home + '.old')
  run('/bin/cp', ['-Rp', options.home + '.old', options.home])
  assert.throws(() => stage(options))
})
