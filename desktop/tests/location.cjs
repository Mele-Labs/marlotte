// Portable. Node only, no compiled workspace, no Electron. Writes only under TMPDIR.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { resolve } = require('../location.cjs')
const tmp = fs.realpathSync(process.env.TMPDIR || require('node:os').tmpdir())
const appData = fs.mkdtempSync(tmp + '/appdata-')
const env = {}
const home = fs.mkdtempSync(tmp + '/home-')
const refused = (args, why) =>
  assert.throws(() => resolve({ env, appData, home, ...args }), (e) => e.code === 'PROFILE_LOCATION', why)
const listing = () => fs.readdirSync(appData).sort()

// Development is persistent, fixed under appData, and has no override.
const dev = resolve({ kind: 'development', appData, env, home })
assert.deepEqual(dev, { kind: 'development', root: path.join(appData, 'Marlotte Development'), persistent: true })
assert.deepEqual(listing(), [], 'resolution creates nothing')
refused({ kind: 'development', base: tmp }, 'development override')
refused({ kind: 'release' }, 'unknown kind')
refused({ kind: 'development', appData: 'relative' }, 'relative appData')
console.log('location PASS development fixed, no override, nothing created')

// Preview and test are disposable and need an explicit absolute base.
const scratch = fs.mkdtempSync(tmp + '/disposable-')
for (const kind of ['preview', 'test']) {
  assert.deepEqual(resolve({ kind, appData, base: scratch, env, home }), { kind, root: path.join(scratch, kind), persistent: false })
  refused({ kind }, kind + ' without base')
  refused({ kind, base: 'relative' }, kind + ' relative base')
}
// 'Marlotte Development' starts with 'Marlotte' but is not inside it.
assert.equal(resolve({ kind: 'preview', appData, base: path.join(appData, '..Marlotte'), env, home }).persistent, false)
console.log('location PASS disposable kinds need an explicit base')

// Overrides can never reach persistent development or production data.
const devRoot = dev.root
const production = path.join(appData, 'Marlotte')
for (const [base, why] of [
  [devRoot, 'base is the development root'],
  [path.join(devRoot, 'nested'), 'base inside development'],
  [path.join(appData, 'marlotte development'), 'case-folded development'],
  [path.join(appData, 'MARLOTTE DEVELOPMENT', 'x'), 'upper-case development'],
  [production, 'production data'],
  [path.join(production, 'Fleet'), 'default Engine home'],
  [path.join(appData, 'marlotte', 'Fleet'), 'case-folded production'],
  [path.join(devRoot, '..', 'Marlotte Development'), 'dot segments'],
]) {
  refused({ kind: 'preview', base }, why)
  refused({ kind: 'test', base }, why)
}
// A root that would contain protected data is refused too.
refused({ kind: 'test', base: path.dirname(appData), appData: path.join(path.dirname(appData), 'test') }, 'contains appData')
console.log('location PASS overrides refused for development, production and case variants')

// Links are resolved before comparison. Dangling links are refused.
fs.mkdirSync(devRoot, { mode: 0o700 })
fs.mkdirSync(path.join(devRoot, 'preview'), { mode: 0o700 })
const links = fs.mkdtempSync(tmp + '/links-')
fs.symlinkSync(devRoot, links + '/to-dev')
refused({ kind: 'preview', base: links + '/to-dev' }, 'link into development')
fs.symlinkSync(path.join(devRoot, 'missing'), links + '/dangling')
refused({ kind: 'preview', base: links + '/dangling' }, 'dangling link into development')
fs.symlinkSync(links + '/nowhere', links + '/unresolved')
refused({ kind: 'test', base: links + '/unresolved' }, 'dangling link anywhere')
console.log('location PASS links resolved, dangling links refused')

// An Engine home named by MARLOTTE_FLEET_HOME is protected, in any normalization.
const engine = path.join(tmp, 'engine-café')
const fleet = { MARLOTTE_FLEET_HOME: engine }
assert.throws(() => resolve({ kind: 'test', appData, home, base: engine, env: fleet }), /protected/)
assert.throws(() => resolve({ kind: 'test', appData, home, base: path.join(tmp, 'engine-café'), env: fleet }), /protected/)
assert.throws(() => resolve({ kind: 'development', appData, home, env: { MARLOTTE_FLEET_HOME: path.join(devRoot, 'Fleet') } }), /Engine home/)
assert.throws(() => resolve({ kind: 'test', appData, home, base: scratch, env: { MARLOTTE_FLEET_HOME: 'relative' } }), /absolute/)
assert.equal(resolve({ kind: 'test', appData, home, base: scratch, env: fleet }).root, path.join(scratch, 'test'))
console.log('location PASS Engine home protected across normalization forms')

// Protection does not depend on the appData a caller passes. The Engine's
// default home comes from HOME, so the home-derived locations hold too.
const support = path.join(home, 'Library', 'Application Support')
const elsewhere = fs.mkdtempSync(tmp + '/other-appdata-')
for (const [base, why] of [
  [path.join(support, 'Marlotte Development'), 'real development root with a substituted appData'],
  [path.join(support, 'marlotte', 'Fleet'), 'real Engine home with a substituted appData'],
])
  refused({ kind: 'test', appData: elsewhere, base }, why)
refused({ kind: 'development', appData: path.join(support, 'Marlotte') }, 'development inside production')
assert.throws(() => resolve({ kind: 'test', appData, base: scratch, env, home: 'relative' }), /absolute/)
console.log('location PASS protection independent of the appData passed')

// A disposable profile can keep its slot's folder name, never another.
assert.equal(resolve({ kind: 'test', appData, home, base: scratch, folder: 'dev', env }).root, path.join(scratch, 'dev'))
assert.equal(resolve({ kind: 'preview', appData, home, base: scratch, folder: 'preview', env }).root, path.join(scratch, 'preview'))
refused({ kind: 'test', base: scratch, folder: '../escape' }, 'folder outside the base')
refused({ kind: 'test', base: scratch, folder: 'Marlotte Development' }, 'unknown folder')
refused({ kind: 'development', folder: 'dev' }, 'development folder override')
refused({ kind: 'test', base: path.join(appData, 'Marlotte Development', '..'), folder: 'dev', appData: path.join(appData, 'Marlotte Development', '..', 'dev') }, 'folder overlapping protected data')
console.log('location PASS disposable folders limited to slot names')
