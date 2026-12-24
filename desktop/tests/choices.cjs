'use strict'
// node --test desktop/tests/choices.cjs. An older copy of the app refuses all its preferences when they hold
// one it doesn't know. So what came later is in a file of its own, and going back a version is safe.
// The older copy here is today's code held to fixtures/first-preferences.json.
const { test, after } = require('node:test'), assert = require('node:assert/strict')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { desktop, open } = require('../profile.cjs')
const early = require('./fixtures/first-preferences.json')

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'choices-model-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
require('node:child_process').execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/model/preferences.ts'], { cwd: path.join(__dirname, '../..'), stdio: 'inherit' })
const model = require(path.join(out, 'preferences.js'))
const known = (id, value) => id.startsWith('word.') ? early.words.includes(id.slice(5)) : !!early.values[id] &&
  (['scale', 'rail'].includes(id) || early.values[id].values.includes(value))
const strict = p => { for (const layer of [p.application, p.device]) for (const [id, v] of Object.entries(layer)) if (!known(id, v)) throw Error('value ' + id); return p }
const older = { ...model, parse: v => strict(model.parse(v)), change: (p, base, edit) => { const r = model.change(p, base, edit); try { strict(r.profile) } catch { return { profile: p, problem: 'invalid' } } return r } }

function make(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'choices-'))), dir = path.join(root, 'records')
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const using = (port, fn) => { try { return fn(port.preferences, (id, value) => {
    const before = port.preferences.snapshot().profile, scope = model.catalog[id].allowed.at(-1), r = port.preferences.save(before.revision, { scope, id, ...value === undefined ? {} : { value } })
    if (!r.problem) assert.equal(r.profile.revision, before.revision + (before[scope][id] === value ? 0 : 1))
    return r.problem
  }, id => model.inspect(port.preferences.snapshot().profile, id, 'device').effective) } finally { port.close() } }
  return { dir, now: fn => using(desktop(root, model), fn), before: fn => using(open(dir, older), fn) }
}

test('the first preferences are as they were, and each one since is named as later', () => {
  for (const id of model.ids) {
    const d = model.catalog[id], was = early.values[id], word = id.startsWith('word.') && early.words.includes(id.slice(5))
    assert.equal(model.first({ id }), !!was || word, id + (was || word ? ' is one of the first' : ' is new: add it to `later` in workspace/model/preferences.ts'))
    if (!model.first({ id })) assert.equal(d.allowed.length, 1, id + ' has one place to be kept')
    if (!was) continue
    assert.deepEqual([...d.allowed], was.scopes)
    if (d.kind === 'scale') assert.deepEqual([d.min, d.max, d.step], was.values)
    else for (const v of d.kind === 'choice' ? d.options.map(x => x[0]) : d.chords) assert.equal(model.first({ id, value: v }), was.values.includes(v), `${id} ${v}`)
    for (const v of d.kind === 'binding' ? was.values : []) assert.ok(d.chords.includes(v), v)
  }
})

test('an older copy opens what this one saved, changes it, and this one has both', t => {
  const { dir, now, before } = make(t)
  now((_, set, get) => {
    assert.equal(set('theme', 'fieldnotes'), undefined); assert.equal(set('send', 'command'), undefined)
    assert.equal(set('search', '⇧K'), undefined); assert.equal(set('larger', 'K'), undefined); assert.equal(set('word.sendWith', 'Post with'), undefined)
    assert.deepEqual(['theme', 'send', 'search', 'larger'].map(get), ['fieldnotes', 'command', '⇧K', 'K'])
  })
  before((p, set, get) => {
    assert.equal(p.snapshot().problem, undefined); assert.deepEqual(['theme', 'search', 'larger'].map(get), ['fieldnotes', 'K', '+'])
    assert.equal(set('scale', 120), undefined); assert.equal(set('word.home', 'Harbor'), undefined)
  })
  now((p, set, get) => {
    assert.equal(p.snapshot().problem, undefined)
    assert.deepEqual(['theme', 'send', 'search', 'larger', 'scale', 'word.home', 'word.sendWith'].map(get), ['fieldnotes', 'command', '⇧K', 'K', 120, 'Harbor', 'Post with'])
  })
  assert.equal(fs.statSync(path.join(dir, 'choices')).mode & 0o777, 0o600)
})

test('this copy opens what an older one saved, with nothing changed', t => {
  const { dir, now, before } = make(t)
  now(() => {}); before((_, set) => { for (const [id, v] of [['theme', 'fieldnotes'], ['art', false], ['reduce', 'on'], ['search', 'J'], ['word.home', 'Harbor']]) assert.equal(set(id, v), undefined) })
  const file = path.join(dir, 'preferences/current'), was = fs.readFileSync(file, 'utf8')
  now((p, _, get) => { assert.equal(p.snapshot().problem, undefined); assert.deepEqual(['theme', 'art', 'reduce', 'search', 'word.home', 'send'].map(get), ['fieldnotes', false, 'on', 'J', 'Harbor', 'return']) })
  assert.equal(fs.readFileSync(file, 'utf8'), was); assert.equal(fs.existsSync(path.join(dir, 'choices')), false)
})

test('a key an older copy gives to something else does not lock the preferences', t => {
  const { now, before } = make(t)
  now((_, set) => { set('search', '⇧K'); set('larger', 'K') })
  before((_, set) => { assert.equal(set('search', 'U'), undefined); assert.equal(set('larger', 'K'), undefined); assert.equal(set('smaller', '+'), undefined) })
  now((_, set, get) => { assert.deepEqual(['search', 'larger', 'smaller'].map(get), ['⇧K', 'K', '+']); set('search', '+') })
  now((p, set, get) => {
    assert.equal(p.snapshot().problem, undefined); assert.equal(set('search', '⇧K'), undefined); assert.equal(set('smaller', '⇧K'), 'invalid'); set('search', '-')
  })
  before((_, set) => assert.equal(set('normal', '-'), undefined))
  now((p, set, get) => { assert.equal(p.snapshot().problem, undefined); assert.deepEqual(['search', 'larger', 'smaller', 'normal'].map(get), ['U', 'K', '+', '-']); assert.equal(set('theme', 'fieldnotes'), undefined) })
})

test('a new shortcut holds once saved, also where an older copy gave one of his away', t => {
  const { now, before } = make(t), keys = get => ['search', 'larger', 'smaller', 'normal'].map(get)
  now((_, set) => { set('search', '⇧K'); set('larger', 'K') })
  before((_, set) => { set('search', 'U'); set('normal', 'K') })
  now((p, set, get) => {
    assert.deepEqual(keys(get), ['U', '+', '-', 'K']); assert.equal(set('search', '⇧P'), undefined); assert.deepEqual(keys(get), ['⇧P', '+', '-', 'K'])
    // A key of the first ones, freeing one he had given away before: nothing else moves.
    assert.equal(set('normal', '0'), undefined); assert.deepEqual(keys(get), ['⇧P', '+', '-', '0'])
    assert.equal(set('larger', '⇧P'), 'invalid'); assert.deepEqual(keys(get), ['⇧P', '+', '-', '0'])
  })
  now((p, set, get) => { assert.equal(p.snapshot().problem, undefined); assert.deepEqual(keys(get), ['⇧P', '+', '-', '0']) })
})

test('and where the first press after going back frees that key', t => {
  const { now, before } = make(t), keys = get => ['search', 'larger', 'smaller', 'normal'].map(get)
  now((_, set) => { set('search', '⇧K'); set('larger', 'K') })
  before((_, set) => { set('search', 'U'); set('normal', 'K') })
  now((p, set, get) => { assert.equal(set('normal', '0'), undefined); assert.deepEqual(keys(get), ['U', '+', '-', '0']) })
  now((p, set, get) => assert.deepEqual(keys(get), ['U', '+', '-', '0']))
})

test('a choice from a newer copy is kept and not used', t => {
  const { dir, now } = make(t), file = path.join(dir, 'choices')
  now((_, set) => set('send', 'command'))
  const kept = JSON.parse(fs.readFileSync(file)); kept.choices.set = { ...kept.choices.set, world: 'forest', search: '⌥F5' }; fs.writeFileSync(file, JSON.stringify(kept))
  now((p, set, get) => { assert.equal(p.snapshot().problem, undefined); assert.equal(get('search'), 'K'); assert.equal(get('send'), 'command'); assert.equal(set('send', 'return'), undefined); assert.equal(p.snapshot().profile.application.world, undefined) })
  assert.deepEqual(JSON.parse(fs.readFileSync(file)).choices.set, { world: 'forest', search: '⌥F5', send: 'return' })
})

test('a stale or wrong edit writes nothing, a reset goes back, and a file that can’t be read is set aside', t => {
  const { dir, now } = make(t), file = path.join(dir, 'choices')
  now((p, set, get) => {
    assert.equal(p.save(4, { scope: 'application', id: 'send', value: 'command' }).problem, 'stale'); assert.equal(set('send', 'enter'), 'invalid'); assert.equal(set('search', 'Q'), 'invalid'); assert.equal(fs.existsSync(file), false)
    set('send', 'command'); assert.equal(set('send'), undefined); assert.equal(get('send'), 'return'); assert.equal(set('theme', 'fieldnotes'), undefined)
  })
  fs.writeFileSync(file, '{"schema":1,', { mode: 0o600 })
  now((p, set, get) => { assert.equal(p.snapshot().problem, undefined); assert.equal(get('theme'), 'fieldnotes'); assert.equal(set('send', 'command'), undefined) })
  assert.equal(fs.readdirSync(dir).filter(n => n.startsWith('choices-unread-')).length, 1)
})
