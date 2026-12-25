'use strict'
// node --test desktop/tests/keeper-records.cjs. Each file that desktop/profile.cjs keeps apart from the preferences, how the owner
// arranged things and chose since, is known to the keeper, by saving each one as the app does. And a check at the end of a file's
// tests fails the file, also when it is run as the walks are.
const { test, after } = require('node:test'), assert = require('node:assert/strict'), { spawnSync, execFileSync } = require('node:child_process')
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { DatabaseSync } = require('node:sqlite')
const { desktop } = require('../profile.cjs'), { keeper } = require('../keeper.cjs'), attention = require('../attention.cjs')

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'records-model-'))
after(() => fs.rmSync(out, { recursive: true, force: true }))
execFileSync('tsc', ['--strict', '--target', 'es2022', '--module', 'commonjs', '--skipLibCheck', '--outDir', out, 'workspace/model/preferences.ts'], { cwd: path.join(__dirname, '../..'), stdio: 'inherit' })
const model = require(path.join(out, 'preferences.js'))
const NAMES = ['attention', 'away', 'beside', 'blocks', 'choices', 'sections', 'sidebar']

test('each one that the app keeps apart, and each it set aside, is in the plain copy and comes back byte for byte', t => {
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'records-')))
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  const base = path.join(top, 'base'), root = path.join(base, 'test'), dir = path.join(root, 'records')
  fs.mkdirSync(path.join(base, 'fixture'), { recursive: true, mode: 0o700 })
  new DatabaseSync(path.join(base, 'fixture/fleet.sqlite')).close()
  fs.mkdirSync(root, { mode: 0o700 })
  const later = model.ids.find(id => model.catalog[id].kind === 'choice' && !model.first({ id }))
  const save = () => {
    const port = desktop(root, model)
    try {
      for (const [name, one] of Object.entries(port).filter(([, one]) => one?.unread)) assert.equal(one.save(name === 'beside' ? 460 : name === 'attention' ? attention.BLANK : '{}'), true, name)
      const { revision } = port.preferences.snapshot().profile, options = model.catalog[later].options.map(([value]) => value), value = options.find(value => value !== model.inspect(port.preferences.snapshot().profile, later, 'device').effective)
      assert.equal(port.preferences.save(revision, { scope: model.catalog[later].allowed.at(-1), id: later, value }).problem, undefined)
    } finally { port.close() }
  }
  save()
  const made = () => fs.readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isFile() && entry.name !== 'conversation-id').map(entry => entry.name).sort()
  assert.deepEqual(made(), NAMES)
  for (const name of NAMES) fs.writeFileSync(path.join(dir, name), 'damaged ' + name)
  save()
  assert.deepEqual(made().map(name => name.replace(/\d+$/, 'N')), NAMES.flatMap(name => [name, name + '-unread-N']))
  // As scripts/try-marlotte has it: only what is known is copied, and `prepare` stops for the rest.
  const keep = keeper({ base, home: 'fixture', profile: 'test', ship: 'marlotte', copies: path.join(top, 'Copies'), all: false })
  assert.deepEqual(keep.unknown(base), [])
  const copy = keep.copyNow([]), again = path.join(top, 'again'), had = Object.fromEntries(made().map(name => [name, fs.readFileSync(path.join(dir, name), 'latin1')]))
  keep.fill(again, keep.listed(copy))
  assert.deepEqual(Object.fromEntries(Object.keys(had).map(name => [name, fs.readFileSync(path.join(again, 'test/records', name), 'latin1')])), had)
})

test('each name that profile.cjs gives a file there is written out, and known', () => {
  const text = fs.readFileSync(path.join(__dirname, '../profile.cjs'), 'utf8'), { strange } = keeper({ base: '/none', home: 'fixture', profile: 'test', ship: 'marlotte', copies: '/none/Copies', all: false })
  const named = [...text.matchAll(/(?<!function )\bapart\(\s*dir\s*,\s*'([a-z]+)'/g)].map(([, name]) => name)
  assert.equal(named.length, [...text.matchAll(/(?<!function )\bapart\(/g)].length, 'one is named another way: nothing here can read it')
  assert.deepEqual([...named].sort(), NAMES)
  const folders = [...text.matchAll(/(?<!function )\bstore\(\s*'([a-z]+)'/g)].map(([, name]) => name)
  assert.deepEqual(folders.sort(), ['draft', 'preferences'])
  for (const name of ['conversation-id', ...named, ...named.map(name => name + '-unread-1798153669681'), ...folders.flatMap(name => ['current', 'previous', 'receipt', 'unconfirmed'].map(file => name + '/' + file))]) assert.ok(!strange('test/records/' + name), name)
  for (const name of ['themes', 'choices-unread-', 'choices.json']) assert.ok(strange('test/records/' + name), name)
})

test('a file nobody knows at the end of a walk fails it, however the walk is run', t => {
  const top = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'walk-end-')))
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  const base = path.join(top, 'base'), records = path.join(base, 'test/records'), crew = path.join(base, 'fixture.crew-hosts/marlotte'), walk = path.join(top, 'walk.cjs')
  fs.mkdirSync(records, { recursive: true }); fs.mkdirSync(crew, { recursive: true })
  const env = { PATH: process.env.PATH }, fixtures = path.join(__dirname, 'fixtures')
  const known = `require(${JSON.stringify(path.join(fixtures, 'known.cjs'))}).leftIn(${JSON.stringify(base)})`, driver = `require(${JSON.stringify(path.join(fixtures, 'desktop-walk.cjs'))})({ base: ${JSON.stringify(base)}, home: ${JSON.stringify(base)}, env: {} })`
  for (const uses of [known, driver]) {
    fs.writeFileSync(walk, `${uses}; require('node:test')('it walks', async () => { await new Promise(go => setTimeout(go, 20)) })`)
    const run = () => spawnSync('/bin/sh', ['-euc', '[ "${WALK:-}" = acceptance ] || env -i PATH="$PATH" "$0" "$1"', process.execPath, walk], { env, encoding: 'utf8' })
    fs.writeFileSync(path.join(records, 'sidebar'), '{}')
    assert.equal(run().status, 0)
    for (const file of [path.join(records, 'themes'), path.join(crew, 'made-up.json')]) {
      fs.writeFileSync(file, '{}')
      const { status, stdout } = run()
      assert.equal(status, 1, stdout); assert.match(stdout, new RegExp(path.basename(file)))
      fs.rmSync(file)
    }
  }
  // Each walk that opens the app in a folder of its own asks for it, by itself or by the driver.
  for (const name of ['conversation', 'notices', 'marlotte-tools', 'pages-desktop']) assert.match(fs.readFileSync(path.join(__dirname, name + '.cjs'), 'utf8'), /^(?:let engine, app; )?require\('\.\/fixtures\/known\.cjs'\)\.leftIn\(base\)$/m, name)
})
