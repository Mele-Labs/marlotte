'use strict'
// node --test desktop/tests/beside-width.cjs. How wide the conversation beside a Page is, in a file of its
// own beside the preferences.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { desktop } = require('../profile.cjs')

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'beside-model-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/model/preferences.ts'], { cwd: path.join(__dirname, '../..'), stdio: 'inherit' })
const model = require(path.join(out, 'preferences.js'))
function make(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'beside-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  return { dir: path.join(root, 'records'), open(fn) { const port = desktop(root, model); try { return fn(port) } finally { port.close() } } }
}

test('the width is there when the app opens again, and nothing else is taken for one', t => {
  const { dir, open } = make(t)
  open(port => { assert.equal(port.beside.read(), undefined); assert.equal(port.beside.save(460), true) })
  open(port => {
    for (const bad of [319, 641, 400.5, '460', null, undefined]) assert.equal(port.beside.save(bad), false)
    assert.equal(port.beside.read(), 460)
  })
  assert.equal(fs.statSync(path.join(dir, 'beside')).mode & 0o777, 0o600)
})

test('the preferences hold nothing of it, so a build that doesn’t know it opens them', t => {
  const { dir, open } = make(t)
  open(port => { port.preferences.save(0, { scope: 'application', id: 'theme', value: 'midnight' }); port.beside.save(460) })
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'preferences/current'), 'utf8'), /beside/)
  assert.equal(model.change(model.fresh(), 0, { scope: 'device', id: 'beside', value: 460 }).problem, 'invalid')
})

test('a file that can’t be read is set aside, and a save cut short does not stop the next', t => {
  const { dir, open } = make(t)
  open(() => {})
  fs.writeFileSync(path.join(dir, 'beside'), '{"schema":2}', { mode: 0o600 })
  fs.writeFileSync(path.join(dir, 'pending'), 'x', { mode: 0o600 })
  open(port => { assert.equal(port.beside.read(), undefined); assert.equal(port.beside.save(460), true) })
  const aside = fs.readdirSync(dir).filter(n => n.startsWith('beside-unread-'))
  assert.equal(fs.readFileSync(path.join(dir, aside[0]), 'utf8'), '{"schema":2}')
  open(port => assert.equal(port.beside.read(), 460))
})
