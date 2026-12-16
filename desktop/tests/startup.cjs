// Portable. Node only: the startup decision, refusal notice and recovery gate
// without Electron or packaging. Writes only under TMPDIR.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { decide, recheck, holding, heldSafely, launch, notice, selectable, confirmed, uncertain } = require('../startup.cjs')
const { identify, assess, desktop } = require('../profile.cjs')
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

// A disposable root may carry no identity. One that is present must be
// compatible with the build's kind and schema; anything else is refused and
// left as found. The recheck after ownership holds disposable roots too.
const stamp = (root, record) =>
  fs.writeFileSync(root + '/profile', JSON.stringify({ format: 1, kind: 'test', schema: 1, id: require('node:crypto').randomUUID(), ...record }), { mode: 0o600 })
function disposableCase(prepare) {
  const base = fs.mkdtempSync(tmp + '/d21-case-')
  fs.mkdirSync(base + '/test', { mode: 0o700 })
  fs.writeFileSync(base + '/test/phase', 'compact', { mode: 0o600 })
  prepare(base + '/test')
  const before = tree(base + '/test')
  const d = decide({ profile: 'test', schema: 1, base, folder: 'test' }, { ...w, basePattern: pattern })
  assert.deepEqual(tree(base + '/test'), before, 'disposable root left as found')
  return { d, root: base + '/test' }
}
const identified = disposableCase((r) => stamp(r, {}))
assert.deepEqual([identified.d.ok, identified.d.persistent], [true, false])
assert.equal(identified.d.identity.kind, 'test')
assert.equal(recheck(identified.d, 1), identified.d)
for (const [prepare, verdict, why] of [
  [(r) => stamp(r, { kind: 'development' }), 'wrong-kind', 'development identity'],
  [(r) => stamp(r, { kind: 'preview' }), 'wrong-kind', 'another disposable kind'],
  [(r) => stamp(r, { schema: 2 }), 'refuse-newer-data', 'newer schema'],
  [(r) => fs.writeFileSync(r + '/profile', '{"format":1}', { mode: 0o600 }), 'unreadable', 'malformed identity'],
  [(r) => { const t = r + '/../elsewhere'; stamp(path.dirname(r), {}); fs.renameSync(path.dirname(r) + '/profile', t); fs.symlinkSync(t, r + '/profile') }, 'unreadable', 'linked identity'],
  [(r) => fs.writeFileSync(r + '/profile.pending-' + 'c'.repeat(32), '{}', { mode: 0o600 }), 'unrecognized', 'identity never completed'],
  [(r) => { stamp(r, {}); fs.mkdirSync(r + '/profile.pending-' + 'd'.repeat(32)) }, 'unsafe', 'unsafe pending entry'],
]) {
  const { d } = disposableCase(prepare)
  assert.deepEqual([d.ok, d.verdict], [false, verdict], why)
}
const linkedSlot = fs.mkdtempSync(tmp + '/d21-link-')
fs.mkdirSync(linkedSlot + '/real', { mode: 0o700 })
fs.symlinkSync(linkedSlot + '/real', linkedSlot + '/test')
assert.equal(decide({ profile: 'test', schema: 1, base: linkedSlot, folder: 'test' }, { ...w, basePattern: pattern }).verdict, 'unsafe', 'linked slot folder')
const bare = disposableCase(() => {})
assert.equal(bare.d.identity, null)
assert.equal(recheck(bare.d, 1), bare.d, 'identity-free root rechecks')
stamp(bare.root, {})
assert.deepEqual([recheck(bare.d, 1).ok, recheck(bare.d, 1).verdict], [false, 'unreadable'], 'identity appeared after ownership')
const changing = disposableCase((r) => stamp(r, {}))
fs.rmSync(changing.root + '/profile')
stamp(changing.root, {})
assert.equal(recheck(changing.d, 1).ok, false, 'identity swapped after ownership')
fs.chmodSync(changing.root, 0o755)
assert.equal(recheck(changing.d, 1).verdict, 'unsafe')
const relinked = disposableCase(() => {})
const movedBase = path.dirname(relinked.root) + '-moved'
fs.renameSync(path.dirname(relinked.root), movedBase)
fs.symlinkSync(movedBase, path.dirname(relinked.root))
assert.equal(recheck(relinked.d, 1).verdict, 'location', 'slot base replaced by a link after ownership')
console.log('startup PASS disposable identities checked when present, and rechecked')

// The notice: Quit only, certainty in the wording, nothing claimed changed.
for (const verdict of [...confirmed, ...uncertain]) {
  const certainty = confirmed.includes(verdict) ? 'confirmed' : 'uncertain'
  const n = notice({ ok: false, verdict, certainty, root: path.join(w.home, 'Library', 'Application Support', 'Marlotte Development') }, w.home)
  assert.deepEqual([n.buttons, n.defaultId, n.cancelId, n.type], [['Quit'], 0, 0, 'warning'], verdict)
  assert.equal(n.message, certainty === 'confirmed' ? "Marlotte Development can't use your data" : "Marlotte Development couldn't check its data folder")
  assert(n.detail.split('\n\n')[0].endsWith(' Startup stopped before your workspace opened.'), verdict)
  assert(!/Nothing was|\bOpen\b|\bMake\b|\bthen\b|\bagain\b|another copy|private folder|overlaps/i.test(n.detail), verdict + ' no remedy or unsupported diagnosis')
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
// Unsafe pending entries and linked parents are refused, as at startup.
const junk = world()
decide(development, junk)
fs.mkdirSync(junk.root + '/profile.pending-' + 'e'.repeat(32))
const junkBefore = tree(junk.root)
assert.deepEqual([selectable(manifest, junk).ok, selectable(manifest, junk).verdict], [false, 'unsafe'])
assert.equal(assess(junk.root, { kind: 'development', schema: 1 }).verdict, 'unsafe')
assert.equal(decide(development, junk).verdict, 'unsafe', 'startup agrees')
assert.deepEqual(tree(junk.root), junkBefore)
const junkFresh = world()
fs.mkdirSync(junkFresh.root, { mode: 0o700 })
fs.symlinkSync('/', junkFresh.root + '/profile.pending-' + 'f'.repeat(32))
assert.deepEqual([selectable(manifest, junkFresh).ok, selectable(manifest, junkFresh).verdict], [false, 'unsafe'])
const linkedRecovery = world()
const recoveryTarget = fs.mkdtempSync(tmp + '/real-recovery-')
const recoveryLink = path.join(linkedRecovery.home, 'linked')
fs.symlinkSync(recoveryTarget, recoveryLink)
assert.deepEqual([selectable(manifest, { ...linkedRecovery, appData: recoveryLink }).ok, selectable(manifest, { ...linkedRecovery, appData: recoveryLink }).verdict], [false, 'location'])
assert.deepEqual(fs.readdirSync(recoveryTarget), [])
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

// The startup sequence, without Electron. Each failure stage is checked on
// its own: before ownership, and after ownership is taken.
function host(v, overrides = {}) {
  const calls = []
  const io = {
    pkg: development,
    where: v,
    paths: (dir) => calls.push(['paths', dir]),
    lock: () => (calls.push(['lock']), true),
    unlock: () => calls.push(['unlock']),
    ...overrides,
  }
  return { plan: launch(io), calls }
}
const pathsAt = (calls) => calls.filter((c) => c[0] === 'paths').map((c) => c[1])
// Initial failure: no holding folder. Nothing is pointed anywhere, and the
// diagnostic carries no path.
const noHold = world()
const initial = host(noHold, { hold: () => { throw Error('no space') } })
assert.deepEqual(initial.plan, { action: 'exit', code: 4, holding: undefined, diagnostic: { refused: 'unavailable', certainty: 'uncertain', stage: 'initial' } })
assert.deepEqual(initial.calls, [])
assert.equal(fs.existsSync(noHold.root), false)
// Pre-lock refusal reuses the holding folder and never takes ownership.
const preLock = world()
seed(preLock.root, { schema: 2 })
const pre = host(preLock)
assert.equal(pre.plan.action, 'refuse')
assert.equal(pre.plan.outcome.verdict, 'refuse-newer-data')
assert.deepEqual(pathsAt(pre.calls), [pre.plan.holding])
assert(!pre.calls.some((c) => c[0] === 'lock'))
assert(heldSafely(pre.plan.holding, preLock))
fs.rmSync(pre.plan.holding, { recursive: true })
// Open: ownership, then recheck, then the holding folder is released.
const opening = world()
const opened2 = host(opening)
assert.deepEqual([opened2.plan.action, opened2.plan.root], ['open', opening.root])
assert.deepEqual(opened2.calls.map((c) => c[0]), ['paths', 'paths', 'lock'])
assert.deepEqual(pathsAt(opened2.calls), [opened2.plan.holding, opening.root])
fs.rmSync(opened2.plan.holding, { recursive: true })
// Another instance owns the profile: exit 0, Chromium moved back out.
const busy = host(world(), { lock: () => false })
assert.deepEqual([busy.plan.action, busy.plan.code], ['exit', 0])
assert.equal(pathsAt(busy.calls).at(-1), busy.plan.holding)
fs.rmSync(busy.plan.holding, { recursive: true })
// Post-lock refusal: ownership is released before Chromium moves back to the
// verified holding folder, which is reused.
const postLock = world()
const swap = (v) => (pkg, where) => {
  const d = decide(pkg, where)
  fs.rmSync(v.root + '/profile')
  fs.writeFileSync(v.root + '/profile', JSON.stringify({ format: 1, kind: 'development', schema: 1, id: require('node:crypto').randomUUID() }), { mode: 0o600 })
  return d
}
const post = host(postLock, { decideWith: swap(postLock) })
assert.deepEqual([post.plan.action, post.plan.outcome.verdict, post.plan.stale], ['refuse', 'unreadable', undefined])
assert.deepEqual(post.calls.map((c) => c[0]), ['paths', 'paths', 'lock', 'unlock', 'paths'])
assert.equal(pathsAt(post.calls).at(-1), post.plan.holding)
assert.equal(pathsAt(post.calls)[0], post.plan.holding, 'the same folder reused')
fs.rmSync(post.plan.holding, { recursive: true })
// Post-lock refusal when the holding folder is no longer safe: a new one.
const unsafeHold = world()
const replaced = host(unsafeHold, { decideWith: swap(unsafeHold), held: () => false })
assert.equal(replaced.plan.action, 'refuse')
assert.notEqual(replaced.plan.holding, replaced.plan.stale)
assert.equal(pathsAt(replaced.calls).at(-1), replaced.plan.holding)
for (const dir of [replaced.plan.holding, replaced.plan.stale]) fs.rmSync(dir, { recursive: true })
// Post-lock failure: no safe folder to return to. Ownership is released
// first, then exit 4 with a path-free diagnostic.
const stranded = world()
let made = 0
const after = host(stranded, {
  decideWith: swap(stranded),
  held: () => false,
  hold: () => {
    if (made++) throw Error('no space')
    return holding(stranded)
  },
})
assert.deepEqual([after.plan.action, after.plan.code, after.plan.diagnostic], ['exit', 4, { refused: 'unavailable', certainty: 'uncertain', stage: 'after-lock' }])
assert.equal(after.calls.at(-1)[0], 'unlock', 'ownership released before exit')
assert(!JSON.stringify(after.plan.diagnostic).includes(tmp))
fs.rmSync(after.plan.holding, { recursive: true })
// A holding folder is reused only while safe.
const safe = world()
const h2 = holding(safe)
assert.equal(heldSafely(h2, safe), true)
fs.chmodSync(h2, 0o755)
assert.equal(heldSafely(h2, safe), false)
fs.rmSync(h2, { recursive: true })
assert.equal(heldSafely(h2, safe), false)
assert.equal(heldSafely(safe.root, safe), false)
console.log('startup PASS launch sequence: initial and post-lock failures, ownership released')
