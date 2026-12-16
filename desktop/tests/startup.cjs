// Portable. Node only: the startup decision, refusal notice and recovery gate
// without Electron or packaging. Writes only under TMPDIR.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { decide, recheck, holding, notice, selectable, confirmed, uncertain } = require('../startup.cjs')
const { identify, desktop } = require('../profile.cjs')
const tmp = fs.realpathSync(process.env.TMPDIR || require('node:os').tmpdir())
const model = { fresh: () => ({ schema: 1, revision: 0 }), parse: (v) => v, change: () => ({ problem: 'unused' }) }

function tree(dir) {
  if (!fs.existsSync(dir)) return null
  const out = []
  const walk = (p) => {
    const s = fs.lstatSync(p)
    const entry = [path.relative(dir, p), s.mode, s.nlink, s.size, s.mtimeMs]
    if (s.isFile()) entry.push(fs.readFileSync(p).toString('base64'))
    out.push(entry)
    if (s.isDirectory()) for (const n of fs.readdirSync(p).sort()) walk(path.join(p, n))
  }
  walk(dir)
  return out
}
function world() {
  const home = fs.mkdtempSync(tmp + '/home-')
  const appData = path.join(home, 'Library', 'Application Support')
  fs.mkdirSync(appData, { recursive: true })
  return { home, appData, root: path.join(appData, 'Marlotte Development'), env: {} }
}
const development = { profile: 'development', schema: 1 }
const seed = (root, record) => {
  fs.mkdirSync(root, { mode: 0o700 })
  fs.writeFileSync(root + '/profile', JSON.stringify({ format: 1, kind: 'development', schema: 1, id: require('node:crypto').randomUUID(), ...record }), { mode: 0o600 })
}

// A plain development build creates and then reopens its persistent profile.
const w = world()
const first = decide(development, w)
assert.equal(first.ok, true)
assert.equal(first.persistent, true)
assert.equal(first.root, w.root)
assert.deepEqual(fs.readdirSync(w.root), ['profile'])
const again = decide(development, w)
assert.equal(again.ok, true)
assert.equal(again.identity.id, first.identity.id)
assert.equal(recheck(again, 1), again)
console.log('startup PASS development profile created at run time, then reopened')

// Every refusal opens nothing and leaves the profile as found.
function refused(prepare, verdict, certainty, why) {
  const v = world()
  prepare(v)
  const before = tree(v.root)
  const d = decide(development, v)
  assert.equal(d.ok, false, why)
  assert.equal(d.verdict, verdict, why)
  assert.equal(d.certainty, certainty, why)
  assert.deepEqual(tree(v.root), before, why + ' preserved')
  return v
}
refused((v) => seed(v.root, { schema: 2 }), 'refuse-newer-data', 'confirmed', 'newer data')
refused((v) => seed(v.root, { kind: 'test' }), 'wrong-kind', 'confirmed', 'another kind')
refused((v) => seed(v.root, { format: 2 }), 'unknown-format', 'confirmed', 'unknown format')
refused((v) => {
  fs.mkdirSync(v.root, { mode: 0o700 })
  fs.writeFileSync(v.root + '/notes', 'keep', { mode: 0o600 })
}, 'unrecognized', 'uncertain', 'unrecognized files')
refused((v) => seed(v.root, {}) || fs.writeFileSync(v.root + '/profile', '?'), 'unreadable', 'uncertain', 'damaged identity')
refused((v) => {
  fs.mkdirSync(v.root)
  fs.chmodSync(v.root, 0o755)
}, 'unsafe', 'uncertain', 'shared folder')
const older = world()
seed(older.root, {})
const olderBefore = tree(older.root)
const upgrade = decide({ profile: 'development', schema: 2 }, older)
assert.deepEqual([upgrade.verdict, upgrade.certainty], ['migration-required', 'confirmed'])
assert.deepEqual(tree(older.root), olderBefore)
console.log('startup PASS confirmed and uncertain refusals preserve the profile')

// A location that is not allowed creates nothing.
const blocked = world()
const engine = { MARLOTTE_FLEET_HOME: path.join(blocked.root, 'Fleet') }
const located = decide(development, { ...blocked, env: engine })
assert.deepEqual([located.ok, located.verdict, located.certainty], [false, 'location', 'uncertain'])
assert.equal(fs.existsSync(blocked.root), false)
// The location is checked again immediately before creation.
const moving = world()
let reads = 0
const shifting = { get MARLOTTE_FLEET_HOME() { return reads++ === 0 ? undefined : path.join(moving.root, 'Fleet') } }
const late = decide(development, { ...moving, env: shifting })
assert.deepEqual([late.ok, late.verdict, late.certainty], [false, 'location', 'uncertain'])
assert.equal(fs.existsSync(moving.root), false, 'nothing created after a failed revalidation')
console.log('startup PASS location refused, and revalidated before creation')

// After ownership is taken, a changed identity is refused before data opens.
const swapped = world()
const owned = decide(development, swapped)
fs.rmSync(swapped.root + '/profile')
fs.writeFileSync(swapped.root + '/profile', JSON.stringify({ format: 1, kind: 'development', schema: 1, id: require('node:crypto').randomUUID() }), { mode: 0o600 })
const checked = recheck(owned, 1)
assert.deepEqual([checked.ok, checked.verdict, checked.certainty], [false, 'unreadable', 'uncertain'])
const removed = world()
const gone = decide(development, removed)
fs.rmSync(removed.root, { recursive: true })
assert.equal(recheck(gone, 1).ok, false)
assert.equal(fs.existsSync(removed.root), false, 'recheck creates nothing')
console.log('startup PASS read-only recheck after ownership')

// Temporary profiles are never imported. A legacy disposable profile stays
// untouched while the development build uses its own persistent root.
const legacy = fs.mkdtempSync(tmp + '/d21-legacy-')
fs.mkdirSync(path.join(legacy, 'dev'), { mode: 0o700 })
desktop(path.join(legacy, 'dev'), model).close()
const legacyBefore = tree(legacy)
const fresh = world()
const durable = decide(development, fresh)
assert.equal(durable.ok, true)
assert.deepEqual(fs.readdirSync(fresh.root), ['profile'])
assert.deepEqual(tree(legacy), legacyBefore)
console.log('startup PASS temporary profiles neither imported nor modified')

// Disposable builds keep their slot folder and the harness-seeded contract.
const pattern = new RegExp('^' + tmp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/d21-[\\w-]+$')
const slot = fs.mkdtempSync(tmp + '/d21-slot-')
fs.mkdirSync(slot + '/test', { mode: 0o700 })
fs.writeFileSync(slot + '/test/phase', 'compact', { mode: 0o600 })
const seededBefore = tree(slot + '/test')
const test = decide({ profile: 'test', schema: 1, base: slot, folder: 'test' }, { ...w, basePattern: pattern })
assert.deepEqual([test.ok, test.persistent, test.root], [true, false, slot + '/test'])
assert.deepEqual(tree(slot + '/test'), seededBefore, 'harness files untouched, no identity added')
const trial = decide({ profile: 'test', schema: 1, base: slot, folder: 'dev' }, { ...w, basePattern: pattern })
assert.deepEqual([trial.ok, trial.root], [true, slot + '/dev'])
assert.equal(fs.statSync(slot + '/dev').mode & 0o777, 0o700)
assert.equal(decide({ profile: 'test', schema: 1, base: slot, folder: 'test' }, w).verdict, 'location', 'default base pattern')
assert.equal(decide({ profile: 'preview', schema: 1, base: w.appData, folder: 'preview' }, { ...w, basePattern: /.*/ }).ok, true)
assert.equal(decide({ profile: 'preview', schema: 1, base: path.join(w.root, 'x'), folder: 'preview' }, { ...w, basePattern: /.*/ }).verdict, 'location', 'disposable inside development')
fs.chmodSync(slot + '/dev', 0o755)
assert.equal(decide({ profile: 'test', schema: 1, base: slot, folder: 'dev' }, { ...w, basePattern: pattern }).verdict, 'unsafe')
for (const pkg of [
  { profile: 'development', schema: 1, base: slot },
  { profile: 'development', schema: 0 },
  { profile: 'release', schema: 1 },
  { profile: 'test', schema: 1 },
  { profile: 'test', schema: 1, base: slot, folder: '../x' },
  undefined,
])
  assert.equal(decide(pkg, { ...w, basePattern: pattern }).verdict, 'location', JSON.stringify(pkg))
console.log('startup PASS disposable folders, harness contract and package checks')

// The notice: Quit only, certainty in the wording, nothing claimed changed.
for (const verdict of [...confirmed, ...uncertain]) {
  const certainty = confirmed.includes(verdict) ? 'confirmed' : 'uncertain'
  const n = notice({ ok: false, verdict, certainty, root: path.join(w.home, 'Library', 'Application Support', 'Marlotte Development') }, w.home)
  assert.deepEqual([n.buttons, n.defaultId, n.cancelId, n.type], [['Quit'], 0, 0, 'warning'], verdict)
  assert.equal(n.message, certainty === 'confirmed' ? "Marlotte Development can't use your data" : "Marlotte Development couldn't check its data folder")
  assert(n.detail.includes('Nothing was opened or changed.'), verdict)
  assert(n.detail.endsWith('\n\n~/Library/Application Support/Marlotte Development'), verdict)
  assert(!/undefined|\bJob\b|\bFleet\b/.test(n.message + n.detail), verdict)
  assert(n.detail.split('\n\n')[0].length <= 180, verdict + ' copy budget')
  assert(!/didn't create|isn't allowed|\brecord\b/.test(n.detail), verdict + ' claims no unknown cause')
}
assert(!notice({ ok: false, verdict: 'location', certainty: 'uncertain' }).detail.includes('\n'), 'no path when unknown')
console.log('startup PASS refusal notice offers Quit only and states certainty')

// External recovery is read only: it never creates or repairs a profile.
const manifest = { profile: 'development', schema: 1 }
const empty = world()
assert.deepEqual([selectable(manifest, empty).ok, selectable(manifest, empty).verdict], [true, 'absent'])
assert.equal(fs.existsSync(empty.root), false)
const usable = world()
decide(development, usable)
const usableBefore = tree(usable.root)
assert.equal(selectable(manifest, usable).ok, true)
assert.equal(selectable({ profile: 'development', schema: 2 }, usable).verdict, 'migration-required')
assert.equal(selectable({ ...manifest, root: '/private/tmp/d21-x/dev' }, usable).ok, false)
assert.equal(selectable({ profile: 'preview', schema: 1 }, usable).ok, false)
assert.deepEqual(tree(usable.root), usableBefore)
const pending = world()
fs.mkdirSync(pending.root, { mode: 0o700 })
fs.writeFileSync(pending.root + '/profile.pending-' + 'b'.repeat(32), '{}', { mode: 0o600 })
const pendingBefore = tree(pending.root)
assert.deepEqual([selectable(manifest, pending).ok, selectable(manifest, pending).verdict], [true, 'fresh'])
assert.deepEqual(tree(pending.root), pendingBefore, 'abandoned scratch left for the app to clear')
const newer = world()
seed(newer.root, { schema: 2 })
const newerBefore = tree(newer.root)
assert.equal(selectable(manifest, newer).ok, false)
assert.deepEqual(tree(newer.root), newerBefore)
console.log('startup PASS recovery selection gated read-only on the profile')

// The holding folder is private and empty, and the guard never fails open.
assert.throws(() => holding(), /absolute appData/)
assert.throws(() => holding({ appData: 'relative' }), /absolute appData/)
const held = holding({ appData: newer.appData, home: newer.home, env: {} })
assert.equal(fs.statSync(held).mode & 0o777, 0o700)
assert.deepEqual(fs.readdirSync(held), [])
fs.rmSync(held, { recursive: true })
console.log('startup PASS holding folder private')

// identify never creates a root when revalidation fails.
const guarded = world()
assert.equal(identify(guarded.root, { kind: 'development', schema: 1 }, undefined, () => false).verdict, 'unsafe')
assert.equal(identify(guarded.root, { kind: 'development', schema: 1 }, undefined, () => { throw Error('moved') }).verdict, 'unsafe')
assert.equal(fs.existsSync(guarded.root), false)
console.log('startup PASS identify creates nothing when revalidation fails')

// A file system error while setting up the root is a refusal, never a throw.
const full = world()
const realOpen = fs.openSync
fs.openSync = (file, ...rest) => {
  if (String(file).includes('profile.pending-')) {
    const e = Error('no space')
    e.code = 'ENOSPC'
    throw e
  }
  return realOpen(file, ...rest)
}
let spaceless
try {
  spaceless = decide(development, full)
} finally {
  fs.openSync = realOpen
}
assert.deepEqual([spaceless.ok, spaceless.verdict, spaceless.certainty], [false, 'unavailable', 'uncertain'])
const unreadableAfter = world()
const opened = decide(development, unreadableAfter)
const realLstat = fs.lstatSync
fs.lstatSync = () => {
  const e = Error('denied')
  e.code = 'EIO'
  throw e
}
let rechecked
try {
  rechecked = recheck(opened, 1)
} finally {
  fs.lstatSync = realLstat
}
assert.equal(rechecked.ok, false)
assert.equal(rechecked.certainty, 'uncertain')
const thrown = recheck(opened, 0)
assert.deepEqual([thrown.ok, thrown.verdict, thrown.certainty], [false, 'unavailable', 'uncertain'])
console.log('startup PASS file system errors become refusals, not exceptions')

// A linked parent folder is refused before anything is created.
const linkedHome = world()
const realSupport = fs.mkdtempSync(tmp + '/real-support-')
const linkedAppData = path.join(linkedHome.home, 'linked-support')
fs.symlinkSync(realSupport, linkedAppData)
const throughLink = decide(development, { ...linkedHome, appData: linkedAppData })
assert.deepEqual([throughLink.ok, throughLink.verdict], [false, 'location'])
assert.deepEqual(fs.readdirSync(realSupport), [], 'nothing created through the link')
// An existing root behind a linked parent is a location problem too.
fs.mkdirSync(path.join(realSupport, 'Marlotte Development'), { mode: 0o700 })
const existingBehind = decide(development, { ...linkedHome, appData: linkedAppData })
assert.deepEqual([existingBehind.ok, existingBehind.verdict], [false, 'location'])
// The holding folder never lands in or around protected data.
const crowded = world()
fs.mkdirSync(crowded.root, { mode: 0o700 })
const inside = holding({ appData: crowded.appData, home: crowded.home, env: {}, candidates: [crowded.root, tmp] })
assert(!inside.startsWith(crowded.root), 'skipped the protected candidate')
assert.deepEqual(fs.readdirSync(crowded.root), [])
fs.rmSync(inside, { recursive: true })
assert.throws(() => holding({ appData: crowded.appData, home: crowded.home, env: {}, candidates: [crowded.root] }))
console.log('startup PASS linked parents refused, holding kept out of protected data')
