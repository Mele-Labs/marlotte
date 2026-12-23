'use strict'
// How each Ship's sections are shown (Customize), in a file of its own beside the preferences.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { desktop } = require('../profile.cjs')
require('node:module').registerHooks({ resolve: (id, context, next) =>
  next(context.parentURL?.endsWith('.ts') && id.startsWith('.') ? id + '.ts' : id, context) })

const good = { demo: { home: { order: ['focus', 'needs'], parts: { pages: { hide: true, size: 120, space: 'tight' } } } }, other: { voyage: { parts: {} } } }
async function make(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sections-')))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const model = await import('../../workspace/model/preferences.ts')
  return { model, file: path.join(root, 'records/sections'), dir: path.join(root, 'records'), open(fn) { const port = desktop(root, model); try { return fn(port) } finally { port.close() } } }
}

test('what was chosen is there when the app opens again, and nothing else is taken for it', async t => {
  const { model, file, open } = await make(t), text = JSON.stringify(good)
  open(port => { assert.equal(port.sections.read(), ''); assert.equal(port.sections.save(text), true) })
  open(port => {
    assert.deepEqual(model.arrangements(port.sections.read()), good)
    const part = look => ({ demo: { home: { parts: { pages: look } } } })
    for (const bad of ['{', '[]', 'null', 7, ' '.repeat(20_000), part({ size: 85 }), part({ size: 160 }), part({ size: 105 }), part({ hide: false }), part({ space: 'wide' }), part({ css: 'x' }),
      { demo: { home: {} } }, { demo: { home: { parts: {}, order: ['a', 'a'] } } }, { demo: { home: { parts: {}, order: ['{}'] } } }, { 'a b': {} }, { demo: { 'x}y': { parts: {} } } }])
      assert.equal(port.sections.save(typeof bad === 'object' ? JSON.stringify(bad) : bad), false, JSON.stringify(bad).slice(0, 60))
    assert.equal(port.sections.read(), text)
  })
  assert.equal(fs.statSync(file).mode & 0o777, 0o600)
})

test('the preferences hold nothing of it, so a build that doesn’t know it opens them', async t => {
  const { model, dir, open } = await make(t)
  const text = JSON.stringify(good)
  open(port => { port.preferences.save(0, { scope: 'application', id: 'theme', value: 'midnight' }); port.sections.save(text) })
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'preferences/current'), 'utf8'), /sections/)
  assert.equal(model.change(model.fresh(), 0, { scope: 'device', id: 'sections', value: text }).problem, 'invalid')
})

test('a file that can’t be read is set aside, and a save cut short does not stop the next', async t => {
  const { file, dir, open } = await make(t)
  open(() => {})
  fs.writeFileSync(file, '{"schema":2}', { mode: 0o600 })
  fs.writeFileSync(path.join(dir, 'pending'), 'x', { mode: 0o600 })
  open(port => { assert.equal(port.sections.read(), ''); assert.equal(port.sections.save(JSON.stringify(good)), true) })
  const aside = fs.readdirSync(dir).filter(n => n.startsWith('sections-unread-'))
  assert.equal(aside.length, 1)
  assert.equal(fs.readFileSync(path.join(dir, aside[0]), 'utf8'), '{"schema":2}')
  open(port => assert.equal(port.sections.read(), JSON.stringify(good)))
})
